'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../http');
const { get, post, patch } = require('../router');
const { publicUser, roleLabel, maskPhone } = require('../auth');
const { hashPassword } = require('../passwords');
const { nowIso, formatDate } = require('../time');
const domain = require('../domain');
const validate = require('../validate');

function userAdminView(store, user) {
  return {
    ...publicUser(user, { id: 'admin', role: 'admin' }),
    username: user.username || '',
    phone: '',
    maskedPhone: '',
    lastIp: user.lastIp || '',
    ipEvents: user.ipEvents || [],
    roleLabel: roleLabel(user.role),
    lastLoginLabel: user.lastLoginAt ? formatDate(user.lastLoginAt, true) : '从未登录',
    createdAtLabel: formatDate(user.createdAt),
    counts: {
      posts: store.db.posts.filter((post) => post.userId === user.id).length,
      approvedPosts: store.db.posts.filter((post) => post.userId === user.id && post.status === 'approved').length,
      checkins: store.db.checkins.filter((checkin) => checkin.userId === user.id).length,
    },
    moderatorDemotedReason: user.moderatorDemotedReason || '',
    demo: Boolean(user.demo),
  };
}

function registerAdminRoutes() {
  get(
    '/api/admin/posts',
    async (ctx) => {
      const q = validate.text(ctx.query.get('q') || '', { max: 60, label: '搜索词' }).toLowerCase();
      const status = ctx.query.get('status') || '';
      const page = validate.integer(ctx.query.get('page'), { min: 1, max: 500, fallback: 1 });
      const pageSize = validate.integer(ctx.query.get('pageSize'), { min: 1, max: 100, fallback: 30 });
      let posts = [...ctx.store.db.posts];
      if (status) {
        validate.oneOf(status, ['pending', 'approved', 'rejected'], '作品状态');
        posts = posts.filter((post) => post.status === status);
      }
      if (q) {
        posts = posts.filter((post) => {
          const author = ctx.store.userById(post.userId);
          return [post.title, post.description, ...(post.tags || []), author ? author.nickname : '']
            .join(' ')
            .toLowerCase()
            .includes(q);
        });
      }
      posts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const total = posts.length;
      const start = (page - 1) * pageSize;
      return {
        ok: true,
        posts: posts
          .slice(start, start + pageSize)
          .map((post) => domain.serializePost(ctx.store, post, ctx.user)),
        total,
        page,
        pageSize,
        pages: Math.max(1, Math.ceil(total / pageSize)),
        stats: {
          total: ctx.store.db.posts.length,
          approved: ctx.store.db.posts.filter((post) => post.status === 'approved').length,
          pending: ctx.store.db.posts.filter((post) => post.status === 'pending').length,
          rejected: ctx.store.db.posts.filter((post) => post.status === 'rejected').length,
        },
      };
    },
    { roles: ['admin'] },
  );

  get(
    '/api/admin/users',
    async (ctx) => {
      const q = validate.text(ctx.query.get('q') || '', { max: 40, label: '搜索词' }).toLowerCase();
      const role = ctx.query.get('role') || '';
      const status = ctx.query.get('status') || '';
      const page = validate.integer(ctx.query.get('page'), { min: 1, max: 500, fallback: 1 });
      const pageSize = validate.integer(ctx.query.get('pageSize'), { min: 1, max: 100, fallback: 30 });
      let users = [...ctx.store.db.users];
      if (q) {
        users = users.filter(
          (user) =>
            user.nickname.toLowerCase().includes(q) ||
            String(user.username || '').toLowerCase().includes(q),
        );
      }
      if (role) users = users.filter((user) => user.role === role);
      if (status) users = users.filter((user) => user.status === status);
      users.sort((a, b) => {
        const rank = { pending: 0, member: 1, moderator: 2, admin: 3 };
        const order = (rank[a.role] ?? 9) - (rank[b.role] ?? 9);
        return order !== 0 ? order : b.createdAt.localeCompare(a.createdAt);
      });
      const total = users.length;
      const start = (page - 1) * pageSize;
      return {
        ok: true,
        users: users.slice(start, start + pageSize).map((user) => userAdminView(ctx.store, user)),
        total,
        page,
        pageSize,
        pages: Math.max(1, Math.ceil(total / pageSize)),
        stats: {
          total: ctx.store.db.users.length,
          pending: ctx.store.db.users.filter((user) => user.role === 'pending').length,
          members: ctx.store.db.users.filter((user) => user.role === 'member').length,
          moderators: ctx.store.db.users.filter((user) => user.role === 'moderator').length,
          banned: ctx.store.db.users.filter((user) => user.status === 'banned').length,
          works: ctx.store.db.posts.length,
        },
      };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/users/:id/role',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能修改屿主账号。', 'protected');
      const role = validate.oneOf(ctx.body.role, ['member', 'moderator'], '身份');
      if (role === 'moderator' && target.status !== 'active') {
        throw new ApiError(400, '封禁中的账号不能设为审核员。', 'banned');
      }
      const previous = target.role;
      if (previous === role) return { ok: true, message: '身份没有变化。' };
      target.role = role;
      if (role === 'moderator') {
        target.moderatorAt = nowIso();
        target.moderatorDemotedAt = null;
        target.moderatorDemotedReason = '';
      }
      ctx.store.addNotification(
        target.id,
        role === 'moderator' ? 'moderator_approved' : 'moderator_demoted',
        role === 'moderator' ? '加入审核团队' : '审核员资格已调整',
        role === 'moderator'
          ? '屿主将你加入了审核团队，你现在可以审核作品与申请。'
          : '屿主已将你的身份调整为正式岛民。',
        role === 'moderator' ? '#/review' : '#/studio',
      );
      ctx.store.audit(ctx.user, 'role_change', 'user', target.id, `${target.nickname}：${previous} → ${role}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '身份已更新。', user: userAdminView(ctx.store, target) };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/users/:id/ban',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能封禁屿主账号。', 'protected');
      if (target.status === 'banned') throw new ApiError(409, '该账号已在封禁中。', 'already_banned');
      const reason = validate.text(ctx.body.reason, { max: 300, label: '封禁原因' }) || '违反绘屿社区规则。';
      target.status = 'banned';
      target.bannedAt = nowIso();
      target.bannedReason = reason;
      for (const [token, session] of Object.entries(ctx.store.db.sessions)) {
        if (session.userId === target.id) delete ctx.store.db.sessions[token];
      }
      ctx.store.audit(ctx.user, 'ban_user', 'user', target.id, `${target.nickname}：${reason}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '账号已封禁。' };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/users/:id/unban',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.status !== 'banned') throw new ApiError(400, '该账号没有被封禁。', 'not_banned');
      target.status = 'active';
      target.bannedAt = null;
      target.bannedReason = '';
      target.ipEvents = [];
      ctx.store.addNotification(
        target.id,
        'unban',
        '账号已恢复',
        '屿主已解除你的账号限制，请遵守社区规则。',
        '#/',
      );
      ctx.store.audit(ctx.user, 'unban_user', 'user', target.id, `${target.nickname} 解除封禁`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '账号已恢复。' };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/users/:id/reset-password',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能在后台重置屿主密码。', 'protected');
      const tempPassword = `HY${crypto.randomBytes(5).toString('hex')}${crypto.randomInt(10, 99)}`;
      const { salt, hash } = hashPassword(tempPassword);
      target.passwordSalt = salt;
      target.passwordHash = hash;
      for (const [token, session] of Object.entries(ctx.store.db.sessions)) {
        if (session.userId === target.id) delete ctx.store.db.sessions[token];
      }
      ctx.store.audit(ctx.user, 'reset_password', 'user', target.id, `重置 ${target.nickname} 的密码`, ctx.ip);
      ctx.store.save();
      return { ok: true, tempPassword, message: '临时密码只显示这一次，请转交给用户。' };
    },
    { roles: ['admin'] },
  );

  get(
    '/api/admin/audit',
    async (ctx) => {
      const page = validate.integer(ctx.query.get('page'), { min: 1, max: 500, fallback: 1 });
      const pageSize = validate.integer(ctx.query.get('pageSize'), { min: 1, max: 100, fallback: 40 });
      const entries = ctx.store.db.audit;
      const start = (page - 1) * pageSize;
      return {
        ok: true,
        entries: entries.slice(start, start + pageSize).map((entry) => ({
          ...entry,
          when: formatDate(entry.createdAt, true),
        })),
        total: entries.length,
        page,
        pages: Math.max(1, Math.ceil(entries.length / pageSize)),
      };
    },
    { roles: ['admin'] },
  );

  get('/api/admin/settings', async (ctx) => ({ ok: true, settings: ctx.store.settings }), { roles: ['admin'] });

  patch(
    '/api/admin/settings',
    async (ctx) => {
      const settings = ctx.store.settings;
      if (ctx.body.ipWindowMinutes !== undefined) {
        settings.ipWindowMinutes = validate.integer(ctx.body.ipWindowMinutes, { min: 1, max: 60, label: 'IP 统计窗口' });
      }
      if (ctx.body.ipDistinctLimit !== undefined) {
        settings.ipDistinctLimit = validate.integer(ctx.body.ipDistinctLimit, { min: 2, max: 10, label: 'IP 数量阈值' });
      }
      if (ctx.body.ipAutoBan !== undefined) {
        settings.ipAutoBan = Boolean(ctx.body.ipAutoBan);
      }
      if (ctx.body.moderatorInactiveDays !== undefined) {
        settings.moderatorInactiveDays = validate.integer(ctx.body.moderatorInactiveDays, {
          min: 1,
          max: 365,
          label: '闲置天数',
        });
      }
      for (const key of ['exemptAdminFromIpBan', 'reviewersCanReviewCheckins', 'registrationOpen']) {
        if (ctx.body[key] !== undefined) settings[key] = Boolean(ctx.body[key]);
      }
      ctx.store.audit(ctx.user, 'settings_update', 'settings', 'site', JSON.stringify(settings), ctx.ip);
      ctx.store.save();
      return { ok: true, settings };
    },
    { roles: ['admin'] },
  );
}

module.exports = { registerAdminRoutes };
