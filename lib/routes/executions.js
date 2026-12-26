'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { nowIso } = require('../time');
const validate = require('../validate');
const { requireLevel } = require('../access');
const { releaseExpiredExecutions, clearUserBan } = require('../executions');
const { setBan } = require('../bans');

const MANAGERS = ['admin', 'chancellor'];

function isManager(user) {
  return Boolean(user && MANAGERS.includes(user.role));
}

function serialize(store, viewer, execution) {
  const user = store.userById(execution.userId);
  const executor = store.userById(execution.executedBy);
  return {
    id: execution.id,
    user: user ? publicUser(user, viewer) : null,
    reason: execution.reason,
    status: execution.status,
    executedAt: execution.executedAt,
    releaseAt: execution.releaseAt,
    releasedAt: execution.releasedAt || null,
    executedBy: executor ? publicUser(executor, viewer) : null,
    remainingMs: execution.status === 'active' ? Math.max(0, new Date(execution.releaseAt) - Date.now()) : 0,
  };
}

function registerExecutionRoutes() {
  get(
    '/api/executions',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      if (releaseExpiredExecutions(ctx.store)) ctx.store.save();
      const executions = ctx.store.db.executions
        .slice()
        .sort((a, b) => b.executedAt.localeCompare(a.executedAt));
      const active = executions.filter((item) => item.status === 'active');
      const released = executions.filter((item) => item.status !== 'active').slice(0, 12);
      const candidates = isManager(viewer)
        ? ctx.store.db.users
            .filter((user) => user.status === 'active' && !['admin', 'chancellor'].includes(user.role))
            .sort((a, b) => a.nickname.localeCompare(b.nickname, 'zh'))
            .map((user) => publicUser(user, viewer))
        : [];
      return {
        ok: true,
        active: active.map((item) => serialize(ctx.store, viewer, item)),
        released: released.map((item) => serialize(ctx.store, viewer, item)),
        canManage: isManager(viewer),
        candidates,
      };
    },
    { public: true },
  );

  get(
    '/api/executions/search',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      if (releaseExpiredExecutions(ctx.store)) ctx.store.save();
      const rawQuery = String(ctx.query.get('q') || '').trim().slice(0, 80);
      if (!rawQuery) return { ok: true, query: '', records: [], users: [] };
      const needle = rawQuery.toLowerCase();
      const records = ctx.store.db.executions
        .slice()
        .sort((a, b) => b.executedAt.localeCompare(a.executedAt))
        .filter((execution) => {
          const target = ctx.store.userById(execution.userId);
          const executor = ctx.store.userById(execution.executedBy);
          return [
            target && target.nickname,
            target && target.username,
            execution.reason,
            executor && executor.nickname,
            executor && executor.username,
          ].some((value) => String(value || '').toLowerCase().includes(needle));
        })
        .map((execution) => serialize(ctx.store, viewer, execution));
      const users = [];
      const seen = new Set();
      for (const record of records) {
        if (!record.user || seen.has(record.user.id)) continue;
        seen.add(record.user.id);
        users.push(record.user);
      }
      return { ok: true, query: rawQuery, records, users };
    },
    { public: true },
  );

  post(
    '/api/executions',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      if (!isManager(ctx.user)) throw new ApiError(403, '只有宰相和屿主可以使用处刑。', 'forbidden');
      const target = ctx.store.userById(ctx.body.userId);
      if (!target) throw new ApiError(404, '找不到这个账号。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能处刑屿主。', 'protected');
      if (target.role === 'chancellor' && ctx.user.role !== 'admin') {
        throw new ApiError(403, '宰相不能处刑其他宰相。', 'protected');
      }
      if (target.id === ctx.user.id) throw new ApiError(400, '不能处刑自己。', 'self');
      if (target.status === 'banned') throw new ApiError(409, '该账号已经在封禁或处刑中。', 'banned');
      const reason = validate.text(ctx.body.reason, { min: 2, max: 500, label: '处刑原因', required: true });
      const days = Number.parseInt(ctx.body.days, 10);
      if (!Number.isFinite(days) || days < 1 || days > 365) {
        throw new ApiError(400, '处刑时间需要在 1 到 365 天之间。', 'days');
      }
      const now = Date.now();
      const execution = {
        id: ctx.store.nextId('ex'),
        userId: target.id,
        reason,
        executedBy: ctx.user.id,
        status: 'active',
        executedAt: new Date(now).toISOString(),
        releaseAt: new Date(now + days * 86400000).toISOString(),
        releasedAt: null,
      };
      setBan(target, { by: ctx.user, reason, at: execution.executedAt, until: execution.releaseAt });
      target.executionId = execution.id;
      ctx.store.db.executions.push(execution);
      for (const [token, session] of Object.entries(ctx.store.db.sessions)) {
        if (session.userId === target.id) delete ctx.store.db.sessions[token];
      }
      ctx.store.addNotification(
        target.id,
        'execution',
        '你被处以处刑',
        `原因：${reason}。处刑时间 ${days} 天，将于 ${new Date(execution.releaseAt).toLocaleString('zh-CN')} 自动解封。`,
        '#/executions',
      );
      ctx.store.audit(ctx.user, 'execution_create', 'execution', execution.id, `${target.nickname}：${reason}（${days} 天）`, ctx.ip);
      ctx.store.save();
      return { ok: true, execution: serialize(ctx.store, ctx.user, execution) };
    },
    { roles: MANAGERS },
  );

  del(
    '/api/executions/:id',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      if (!isManager(ctx.user)) throw new ApiError(403, '只有宰相和屿主可以删除处刑记录。', 'forbidden');
      const execution = ctx.store.db.executions.find((item) => item.id === ctx.params.id);
      if (!execution) throw new ApiError(404, '这条处刑记录不存在。', 'not_found');
      if (execution.status === 'active') {
        throw new ApiError(400, '执行中的处刑不能删除，请先解除处刑。', 'active');
      }
      const target = ctx.store.userById(execution.userId);
      ctx.store.db.executions = ctx.store.db.executions.filter((item) => item.id !== execution.id);
      ctx.store.audit(
        ctx.user,
        'execution_delete',
        'execution',
        execution.id,
        `删除 ${target ? target.nickname : execution.userId} 的处刑记录`,
        ctx.ip,
      );
      ctx.store.save();
      return { ok: true };
    },
    { roles: MANAGERS },
  );

  post(
    '/api/executions/:id/release',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      if (!isManager(ctx.user)) throw new ApiError(403, '只有宰相和屿主可以解除处刑。', 'forbidden');
      const execution = ctx.store.db.executions.find((item) => item.id === ctx.params.id);
      if (!execution) throw new ApiError(404, '这条处刑记录不存在。', 'not_found');
      if (execution.status !== 'active') throw new ApiError(409, '这条处刑已经结束。', 'released');
      const target = ctx.store.userById(execution.userId);
      execution.status = 'released';
      execution.releasedAt = nowIso();
      execution.releasedBy = ctx.user.id;
      if (target) {
        clearUserBan(target);
        ctx.store.addNotification(
          target.id,
          'execution_released',
          '处刑已提前结束',
          `${ctx.user.nickname} 解除了你的处刑，账号已恢复。`,
          '#/',
        );
      }
      ctx.store.audit(ctx.user, 'execution_release', 'execution', execution.id, '提前解除处刑', ctx.ip);
      ctx.store.save();
      return { ok: true };
    },
    { roles: MANAGERS },
  );
}

module.exports = { registerExecutionRoutes };
