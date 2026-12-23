'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { nowIso } = require('../time');
const validate = require('../validate');
const { publicUser } = require('../auth');
const { banInfo, clearBan } = require('../bans');

function appealView(store, appeal) {
  const user = store.userById(appeal.userId);
  return {
    ...appeal,
    user: user
      ? {
          id: user.id,
          nickname: user.nickname,
          avatar: user.avatar || '',
          hue: Number.isFinite(user.hue) ? user.hue : 14,
          role: user.role,
          positions: Array.isArray(user.positions) ? user.positions.slice() : [],
          status: user.status,
        }
      : null,
  };
}

function registerAppealRoutes() {
  post(
    '/api/appeals',
    async (ctx) => {
      if (ctx.user.status !== 'banned') {
        throw new ApiError(400, '当前账号没有被封禁，不需要提交封号申诉。', 'not_banned');
      }
      const reason = validate.text(ctx.body.reason, {
        min: 5,
        max: 1000,
        label: '申诉内容',
        required: true,
      });
      const pending = ctx.store.db.appeals.find(
        (appeal) => appeal.userId === ctx.user.id && appeal.status === 'pending',
      );
      if (pending) {
        throw new ApiError(409, '你已有一条待审核的申诉，请等待屿主或宰相处理。', 'already_pending');
      }
      const appeal = {
        id: ctx.store.nextId('ap'),
        userId: ctx.user.id,
        reason,
        status: 'pending',
        createdAt: nowIso(),
        reviewedAt: null,
        reviewedById: null,
        reviewedByName: '',
        reviewNote: '',
      };
      ctx.store.db.appeals.push(appeal);
      for (const staff of ctx.store.db.users.filter(
        (user) => user.status === 'active' && ['admin', 'chancellor'].includes(user.role),
      )) {
        ctx.store.addNotification(
          staff.id,
          'appeal_pending',
          '有新的封号申诉',
          `${ctx.user.nickname} 提交了封号申诉，等待你审核。`,
          '#/admin?tab=bans',
        );
      }
      ctx.store.audit(ctx.user, 'appeal_submit', 'appeal', appeal.id, `提交封号申诉：${reason}`, ctx.ip);
      ctx.store.save();
      return { ok: true, appeal: appealView(ctx.store, appeal), message: '申诉已提交，等待屿主或宰相审核。' };
    },
    { allowBanned: true },
  );

  get(
    '/api/appeals/mine',
    async (ctx) => {
      const appeals = ctx.store.db.appeals
        .filter((appeal) => appeal.userId === ctx.user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((appeal) => appealView(ctx.store, appeal));
      return { ok: true, appeals };
    },
    { allowBanned: true },
  );

  get(
    '/api/admin/bans',
    async (ctx) => {
      const bannedUsers = ctx.store.db.users
        .filter((user) => user.status === 'banned')
        .sort((a, b) => String(b.bannedAt || '').localeCompare(String(a.bannedAt || '')))
        .map((user) => ({
          user: publicUser(user, ctx.user),
          banInfo: banInfo(ctx.store, user),
        }));
      const appeals = ctx.store.db.appeals
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 100)
        .map((appeal) => appealView(ctx.store, appeal));
      return { ok: true, bannedUsers, appeals };
    },
    { roles: ['admin', 'chancellor'] },
  );

  post(
    '/api/admin/appeals/:id/decide',
    async (ctx) => {
      const appeal = ctx.store.db.appeals.find((item) => item.id === ctx.params.id);
      if (!appeal) throw new ApiError(404, '这条申诉不存在。', 'not_found');
      if (appeal.status !== 'pending') {
        throw new ApiError(409, '这条申诉已经处理过了。', 'already_decided');
      }
      const decision = validate.oneOf(ctx.body.decision, ['approve', 'reject'], '申诉决定');
      const note = validate.text(ctx.body.note || '', { max: 500, label: '审核说明' });
      const target = ctx.store.userById(appeal.userId);
      appeal.reviewedAt = nowIso();
      appeal.reviewedById = ctx.user.id;
      appeal.reviewedByName = ctx.user.nickname;
      appeal.reviewNote = note;
      if (decision === 'approve') {
        appeal.status = 'approved';
        if (target) {
          if (target.executionId) {
            const execution = ctx.store.db.executions.find((item) => item.id === target.executionId);
            if (execution && execution.status === 'active') {
              execution.status = 'released';
              execution.releasedAt = nowIso();
              execution.releasedBy = ctx.user.id;
            }
          }
          clearBan(target);
          target.ipEvents = [];
          ctx.store.addNotification(
            target.id,
            'appeal_approved',
            '封号申诉已通过',
            `${ctx.user.nickname} 已撤销你的封号，账号已恢复正常。${note ? `说明：${note}` : ''}`,
            '#/',
          );
        }
        ctx.store.audit(ctx.user, 'appeal_approve', 'appeal', appeal.id, `撤销 ${target ? target.nickname : appeal.userId} 的封号`, ctx.ip);
      } else {
        appeal.status = 'rejected';
        if (target) {
          ctx.store.addNotification(
            target.id,
            'appeal_rejected',
            '封号申诉未通过',
            note || '你的申诉经审核后未通过，账号仍处于封禁状态。',
            '#/notifications',
          );
        }
        ctx.store.audit(ctx.user, 'appeal_reject', 'appeal', appeal.id, `驳回 ${target ? target.nickname : appeal.userId} 的申诉：${note || '未填写说明'}`, ctx.ip);
      }
      ctx.store.save();
      return {
        ok: true,
        appeal: appealView(ctx.store, appeal),
        message: decision === 'approve' ? '已撤销封号并恢复账号。' : '已驳回申诉。',
      };
    },
    { roles: ['admin', 'chancellor'] },
  );
}

module.exports = { registerAppealRoutes };
