'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { removeUserEverywhere } = require('../expel');
const { publicUser, roleLabel, maskPhone } = require('../auth');
const { hashPassword } = require('../passwords');
const { nowIso, formatDate } = require('../time');
const { setBan, banInfo } = require('../bans');
const domain = require('../domain');
const validate = require('../validate');

function protectNpc(actor, target) {
  if (target.isNpc && actor.role !== 'admin') {
    throw new ApiError(403, 'NPC 账号只能由屿主管理。', 'protected');
  }
}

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
    pardoned: Boolean(user.pardoned),
    pardonedAt: user.pardonedAt || null,
    demo: Boolean(user.demo),
    banInfo: user.status === 'banned' ? banInfo(store, user) : null,
  };
}

function moderatorAppointmentView(store, item, viewer) {
  const user = store.userById(item.userId);
  const nominator = store.userById(item.nominatedById);
  return {
    id: item.id,
    status: item.status,
    createdAt: item.createdAt,
    reviewedAt: item.reviewedAt || null,
    reviewerName: item.reviewerName || '',
    reviewNote: item.reviewNote || '',
    nominatedById: item.nominatedById || '',
    nominatedByName: item.nominatedByName || (nominator ? nominator.nickname : '封臣'),
    user: user ? publicUser(user, viewer) : null,
    nominator: nominator
      ? {
          id: nominator.id,
          nickname: nominator.nickname,
          role: nominator.role,
          hue: nominator.hue || 14,
          avatar: nominator.avatar || '',
        }
      : { id: item.nominatedById || '', nickname: item.nominatedByName || '已注销封臣', role: 'lord', hue: 14, avatar: '' },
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
    { roles: ['admin', 'lord', 'chancellor'] },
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
        const rank = { pending: 0, member: 1, moderator: 2, teacher: 2, lord: 3, chancellor: 4, admin: 5 };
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
          teachers: ctx.store.db.users.filter((user) => user.role === 'teacher').length,
          lords: ctx.store.db.users.filter((user) => user.role === 'lord').length,
          chancellors: ctx.store.db.users.filter((user) => user.role === 'chancellor').length,
          banned: ctx.store.db.users.filter((user) => user.status === 'banned').length,
          works: ctx.store.db.posts.length,
        },
      };
    },
    { roles: ['admin', 'lord', 'chancellor'] },
  );

  del(
    '/api/admin/users/:id/expel',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '账号不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能驱逐屿主账号。', 'protected');
      if (target.id === ctx.user.id) throw new ApiError(400, '不能驱逐自己。', 'self');
      const name = target.nickname;
      removeUserEverywhere(ctx.store, target);
      ctx.store.audit(ctx.user, 'user_expel', 'user', target.id, `驱逐账号：${name}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '账号及其全部记录已删除。' };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/users/:id/pardon',
    async (ctx) => {
      if (ctx.user.role !== 'admin') throw new ApiError(403, '只有屿主可以使用赦免。', 'forbidden');
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能赦免屿主账号。', 'protected');
      if (target.pardoned) return { ok: true, user: userAdminView(ctx.store, target), message: '该账号已经被赦免。' };
      target.pardoned = true;
      target.pardonedAt = nowIso();
      target.pardonedBy = ctx.user.id;
      if (target.role === 'pending') {
        target.role = 'member';
        target.formalAt = target.formalAt || nowIso();
      }
      ctx.store.addNotification(
        target.id,
        'pardon',
        '你已被屿主赦免',
        '你不需要完成七日打卡，已解锁全部社区功能。',
        '#/',
      );
      ctx.store.audit(ctx.user, 'user_pardon', 'user', target.id, `赦免账号：${target.nickname}`, ctx.ip);
      ctx.store.save();
      return { ok: true, user: userAdminView(ctx.store, target) };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/users/:id/restart-ritual',
    async (ctx) => {
      if (ctx.user.role !== 'admin') throw new ApiError(403, '只有屿主可以重新开启七日淬炼。', 'forbidden');
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(403, '不能重置屿主账号。', 'protected');
      const timestamp = nowIso();
      target.ritualResetAt = timestamp;
      target.ritualResetBy = ctx.user.id;
      target.ritualResetCount = (target.ritualResetCount || 0) + 1;
      target.roleBeforeRitualReset = target.role;
      target.role = 'pending';
      target.formalAt = null;
      target.pardoned = false;
      target.pardonedAt = null;
      target.pardonedBy = null;
      let archived = 0;
      for (const checkin of ctx.store.db.checkins) {
        if (checkin.userId === target.id && checkin.status === 'pending') {
          checkin.status = 'archived';
          checkin.archivedAt = timestamp;
          checkin.archivedBy = ctx.user.id;
          archived += 1;
        }
      }
      ctx.store.addNotification(
        target.id,
        'ritual_restart',
        '重新进行七日淬炼',
        '屿主要求你重新回到预备岛民，完成七日打卡和转正申请。之前的作品、评论和其他数据都会保留。',
        '#/studio',
      );
      ctx.store.audit(ctx.user, 'user_restart_ritual', 'user', target.id, `重新开启七日淬炼：${target.nickname}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '已重新开启七日淬炼。', archived, user: userAdminView(ctx.store, target) };
    },
    { roles: ['admin'] },
  );

  get(
    '/api/admin/moderator-appointments',
    async (ctx) => {
      const items = (ctx.store.db.moderatorAppointments || [])
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => moderatorAppointmentView(ctx.store, item, ctx.user));
      return { ok: true, items };
    },
    { roles: ['admin', 'chancellor'] },
  );

  post(
    '/api/admin/moderator-appointments/:id/decide',
    async (ctx) => {
      const item = (ctx.store.db.moderatorAppointments || []).find((entry) => entry.id === ctx.params.id);
      if (!item) throw new ApiError(404, '这份审核员任命申请不存在。', 'not_found');
      if (item.status !== 'pending') throw new ApiError(409, '这份审核员任命申请已经处理过了。', 'already_decided');
      const decision = validate.decision(ctx.body.decision);
      const note = validate.text(ctx.body.note || '', { max: 500, label: '审批说明' });
      if (decision === 'reject' && !note) throw new ApiError(400, '驳回时请写一句原因。', 'note_required');
      const target = ctx.store.userById(item.userId);
      if (!target) throw new ApiError(404, '被提名的用户不存在。', 'not_found');
      if (decision === 'approve') {
        if (target.status !== 'active') throw new ApiError(409, '该账号当前状态不能成为审核员。', 'banned');
        if (!['pending', 'member', 'teacher', 'moderator'].includes(target.role)) {
          throw new ApiError(409, '对方当前身份已经变化，不能通过这份任命申请。', 'role');
        }
        target.role = 'moderator';
        target.moderatorAt = nowIso();
        target.moderatorDemotedAt = null;
        target.moderatorDemotedReason = '';
        item.status = 'approved';
        ctx.store.addNotification(
          target.id,
          'moderator_appointment_approved',
          '审核员任命已通过',
          `${ctx.user.nickname} 已通过你的审核员任命申请，你现在可以进入审核台。`,
          '#/review',
        );
        const nominator = ctx.store.userById(item.nominatedById);
        if (nominator) {
          ctx.store.addNotification(
            nominator.id,
            'moderator_appointment_approved',
            '审核员任命已通过',
            `你提名的 ${target.nickname} 已通过审批，正式成为审核员。`,
            '#/admin',
          );
        }
      } else {
        item.status = 'rejected';
        ctx.store.addNotification(
          item.nominatedById,
          'moderator_appointment_rejected',
          '审核员任命未通过',
          `你提名的 ${target.nickname} 未通过审核员任命审批。${note ? `说明：${note}` : ''}`,
          '#/admin',
        );
      }
      item.reviewedAt = nowIso();
      item.reviewerId = ctx.user.id;
      item.reviewerName = ctx.user.nickname;
      item.reviewNote = note;
      ctx.store.audit(
        ctx.user,
        decision === 'approve' ? 'moderator_appointment_approve' : 'moderator_appointment_reject',
        'moderator_appointment',
        item.id,
        `${target.nickname} 的审核员任命${decision === 'approve' ? '通过' : '驳回'}${note ? `：${note}` : ''}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'approve' ? `${target.nickname} 已正式成为审核员。` : '审核员任命申请已驳回。',
        appointment: moderatorAppointmentView(ctx.store, item, ctx.user),
      };
    },
    { roles: ['admin', 'chancellor'] },
  );

  post(
    '/api/admin/users/:id/role',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      protectNpc(ctx.user, target);
      if (target.role === 'admin') throw new ApiError(403, '不能修改屿主账号。', 'protected');
      if (ctx.user.role === 'chancellor' && target.role === 'chancellor') {
        throw new ApiError(403, '宰相不能处置其他宰相，只有屿主可以。', 'protected');
      }
      if (ctx.user.role === 'lord' && ['lord', 'chancellor'].includes(target.role)) {
        throw new ApiError(403, '封臣不能处置封臣或宰相，只有屿主和宰相可以。', 'protected');
      }
      const role = validate.oneOf(
        ctx.body.role,
        ['member', 'moderator', 'teacher', 'lord', 'chancellor'],
        '身份',
      );
      if (role === 'chancellor' && ctx.user.role !== 'admin') {
        throw new ApiError(403, '只有屿主可以任命宰相。', 'forbidden');
      }
      if (role === 'lord' && !['admin', 'chancellor'].includes(ctx.user.role)) {
        throw new ApiError(403, '只有屿主和宰相可以册封封臣。', 'forbidden');
      }
      if (role === 'teacher' && ctx.user.role !== 'admin') {
        throw new ApiError(403, '只有屿主可以任命教师。', 'forbidden');
      }
      if (role === 'moderator' && target.status !== 'active') {
        throw new ApiError(400, '封禁中的账号不能设为审核员。', 'banned');
      }
      const previous = target.role;
      if (previous === role) return { ok: true, message: '身份没有变化。' };
      if (role === 'moderator' && ctx.user.role === 'lord') {
        const pendingAppointment = (ctx.store.db.moderatorAppointments || []).find(
          (item) => item.userId === target.id && item.status === 'pending',
        );
        if (pendingAppointment) {
          throw new ApiError(409, '已有一份待审批的审核员任命申请，请等待宰相或屿主处理。', 'already_pending');
        }
        const appointment = {
          id: ctx.store.nextId('ma'),
          userId: target.id,
          nominatedById: ctx.user.id,
          nominatedByName: ctx.user.nickname,
          nominatedByRole: ctx.user.role,
          status: 'pending',
          createdAt: nowIso(),
          reviewedAt: null,
          reviewerId: null,
          reviewerName: '',
          reviewNote: '',
        };
        if (!Array.isArray(ctx.store.db.moderatorAppointments)) ctx.store.db.moderatorAppointments = [];
        ctx.store.db.moderatorAppointments.push(appointment);
        for (const staff of ctx.store.db.users.filter(
          (user) => user.status === 'active' && ['admin', 'chancellor'].includes(user.role),
        )) {
          ctx.store.addNotification(
            staff.id,
            'moderator_appointment_pending',
            '有新的审核员任命待审批',
            `${ctx.user.nickname}（封臣）提名 ${target.nickname} 担任审核员，等待你审批。`,
            '#/admin?tab=appointments',
          );
        }
        ctx.store.audit(
          ctx.user,
          'moderator_nominate',
          'moderator_appointment',
          appointment.id,
          `${ctx.user.nickname} 提名 ${target.nickname} 为审核员，等待宰相或屿主审批`,
          ctx.ip,
        );
        ctx.store.save();
        return {
          ok: true,
          pending: true,
          message: '已提交审核员任命申请，等待宰相或屿主审批。',
          appointment,
        };
      }
      target.role = role;
      if (role === 'moderator') {
        target.moderatorAt = nowIso();
        target.moderatorDemotedAt = null;
        target.moderatorDemotedReason = '';
      }
      if (role === 'lord') {
        target.lordAt = nowIso();
        target.lordBy = ctx.user.id;
      }
      if (role === 'chancellor') {
        target.chancellorAt = nowIso();
        target.chancellorBy = ctx.user.id;
      }
      const roleTitle =
        role === 'chancellor' ? '宰相' : role === 'lord' ? '封臣' : role === 'teacher' ? '教师' : role === 'moderator' ? '审核员' : '正式岛民';
      ctx.store.addNotification(
        target.id,
        role === 'chancellor' ? 'chancellor_appointed' : role === 'lord' ? 'lord_appointed' : role === 'moderator' ? 'moderator_approved' : 'moderator_demoted',
        role === 'chancellor' ? '受任为宰相' : role === 'lord' ? '受封为封臣' : role === 'teacher' ? '成为教师' : role === 'moderator' ? '加入审核团队' : '身份已调整',
        role === 'chancellor'
          ? '屿主任命你为宰相。你可以册封封臣、管理账号与处刑，但不能任命其他宰相，也不能处置屿主。'
          : role === 'lord'
            ? '你已被册封为封臣。你可以封禁违规账号、任命审核员，但不能对屿主、宰相和其他封臣动手。'
            : role === 'teacher'
              ? '屿主已任命你为教师。你可以在教学区给学生作品写评语和建议。'
              : role === 'moderator'
                ? `${ctx.user.nickname} 将你加入了审核团队，你现在可以审核作品与申请。`
                : `你的身份已被调整为${roleTitle}。`,
        role === 'moderator' ? '#/review' : ['lord', 'chancellor'].includes(role) ? '#/admin' : role === 'teacher' ? '#/teaching' : '#/studio',
      );
      ctx.store.audit(ctx.user, 'role_change', 'user', target.id, `${target.nickname}：${previous} → ${role}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '身份已更新。', user: userAdminView(ctx.store, target) };
    },
    { roles: ['admin', 'lord', 'chancellor'] },
  );

  post(
    '/api/admin/users/:id/ban',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      protectNpc(ctx.user, target);
      if (target.role === 'admin') throw new ApiError(403, '不能封禁屿主账号。', 'protected');
      if (ctx.user.role === 'chancellor' && target.role === 'chancellor') {
        throw new ApiError(403, '宰相不能封禁其他宰相，只有屿主可以。', 'protected');
      }
      if (ctx.user.role === 'lord' && ['lord', 'chancellor'].includes(target.role)) {
        throw new ApiError(403, '封臣不能封禁封臣或宰相，只有屿主和宰相可以。', 'protected');
      }
      if (target.status === 'banned') throw new ApiError(409, '该账号已在封禁中。', 'already_banned');
      const reason = validate.text(ctx.body.reason, { max: 300, label: '封禁原因' }) || '违反初屿社区规则。';
      setBan(target, { by: ctx.user, reason });
      for (const [token, session] of Object.entries(ctx.store.db.sessions)) {
        if (session.userId === target.id) delete ctx.store.db.sessions[token];
      }
      ctx.store.audit(ctx.user, 'ban_user', 'user', target.id, `${target.nickname}：${reason}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '账号已封禁。' };
    },
    { roles: ['admin', 'lord', 'chancellor'] },
  );

  post(
    '/api/admin/users/:id/unban',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      protectNpc(ctx.user, target);
      if (target.role === 'admin') throw new ApiError(403, '不能处置屿主账号。', 'protected');
      if (ctx.user.role === 'chancellor' && target.role === 'chancellor') {
        throw new ApiError(403, '宰相不能处置其他宰相，只有屿主可以。', 'protected');
      }
      if (ctx.user.role === 'lord' && ['lord', 'chancellor'].includes(target.role)) {
        throw new ApiError(403, '封臣不能处置封臣或宰相，只有屿主和宰相可以。', 'protected');
      }
      if (ctx.user.role === 'lord' && ['admin', 'chancellor'].includes(banInfo(ctx.store, target).byRole)) {
        throw new ApiError(403, '屿主或宰相封禁的账号，封臣无权解封。', 'protected');
      }
      if (target.status !== 'banned') throw new ApiError(400, '该账号没有被封禁。', 'not_banned');
      target.status = 'active';
      target.bannedAt = null;
      target.bannedReason = '';
      target.ipEvents = [];
      for (const appeal of ctx.store.db.appeals || []) {
        if (appeal.userId === target.id && appeal.status === 'pending') {
          appeal.status = 'approved';
          appeal.reviewedAt = nowIso();
          appeal.reviewedById = ctx.user.id;
          appeal.reviewedByName = ctx.user.nickname;
          appeal.reviewNote = '管理人员直接解除封禁';
        }
      }
      ctx.store.addNotification(
        target.id,
        'unban',
        '账号已恢复',
        `${ctx.user.nickname} 已解除你的账号限制，请遵守社区规则。`,
        '#/',
      );
      ctx.store.audit(ctx.user, 'unban_user', 'user', target.id, `${target.nickname} 解除封禁`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '账号已恢复。' };
    },
    { roles: ['admin', 'lord', 'chancellor'] },
  );

  post(
    '/api/admin/users/:id/reset-password',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      protectNpc(ctx.user, target);
      if (target.role === 'admin') throw new ApiError(403, '不能在后台重置屿主密码。', 'protected');
      if (ctx.user.role === 'chancellor' && target.role === 'chancellor') {
        throw new ApiError(403, '宰相不能重置其他宰相的密码。', 'protected');
      }
      if (ctx.user.role === 'lord' && ['lord', 'chancellor'].includes(target.role)) {
        throw new ApiError(403, '封臣不能重置封臣或宰相的密码。', 'protected');
      }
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
    { roles: ['admin', 'lord', 'chancellor'] },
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
