'use strict';

const crypto = require('node:crypto');
const config = require('../config');
const { ApiError, clientMeta } = require('../http');
const { get, post, patch } = require('../router');
const { hashPassword, verifyPassword } = require('../passwords');
const { createSession, destroySession, publicUser } = require('../auth');
const { parseCookies } = require('../http');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { nowIso, dayKey, formatDate } = require('../time');
const domain = require('../domain');
const { releaseExpiredExecutions } = require('../executions');
const { banInfo } = require('../bans');
const { hasAnyRole } = require('../roles');
const { SESSION_COOKIE } = require('../auth');
const {
  findUsernameConflict,
  findNicknameConflict,
  identityMessage,
  reserveNickname,
  nameKey,
} = require('../identity');

const DUMMY = hashPassword('not-a-real-password-123');

function unreadCount(store, userId) {
  return store.db.notifications.filter((item) => item.userId === userId && !item.readAt).length;
}

function mePayload(store, user) {
  const summary = user.role === 'admin' ? null : domain.checkinSummary(store, user);
  return {
    ok: true,
    user: publicUser(user, user),
    summary,
    onboarding: domain.onboarding(store, user),
    eligibility: hasAnyRole(user, ['member', 'moderator', 'lord', 'chancellor', 'admin'])
      ? domain.moderatorEligibility(store, user)
      : null,
    unread: unreadCount(store, user.id),
    unreadMessages: store.db.messages.filter(
      (message) =>
        message.toId === user.id &&
        !message.readAt &&
        !(message.deletedFor || []).includes(user.id),
    ).length,
    lobbyUnread: domain.lobbyUnreadCount(store, user),
    banInfo: user.status === 'banned' ? banInfo(store, user) : null,
    review: hasAnyRole(user, ['moderator', 'lord', 'chancellor', 'admin'])
      ? (hasAnyRole(user, ['admin', 'lord', 'chancellor'])
          ? domain.reviewSummary(store)
          : { posts: domain.reviewSummary(store).posts })
      : null,
    constants: {
      checkinDays: config.constants.checkinDays,
      moderatorWorks: config.constants.moderatorWorks,
      moderatorInactiveDays: store.settings.moderatorInactiveDays,
      ipWindowMinutes: store.settings.ipWindowMinutes,
      ipDistinctLimit: store.settings.ipDistinctLimit,
    },
  };
}

function registerAuthRoutes() {
  get(
    '/api/site',
    async (ctx) => {
      return {
        ok: true,
        siteName: config.siteName,
        stats: domain.publicStats(ctx.store),
        registrationOpen: ctx.store.settings.registrationOpen !== false,
        constants: {
          checkinDays: config.constants.checkinDays,
          moderatorWorks: config.constants.moderatorWorks,
          moderatorInactiveDays: ctx.store.settings.moderatorInactiveDays,
          ipWindowMinutes: ctx.store.settings.ipWindowMinutes,
          ipDistinctLimit: ctx.store.settings.ipDistinctLimit,
        },
        announcements: {
          version: 3,
          title: '上岛之前，请读这几条',
          subtitle: '初屿只接受真实、原创、被尊重的画。',
          items: [
            {
              title: '禁止 AI 融图与 AI 生图',
              body: '不接受 AI 融合、AI 生成、AI 扩图或把 AI 结果当作手绘作品发布。请让每一笔都来自你自己的手。（备注：这不代表否定 AI；融图和生图功能在本网站不支持。）',
            },
            {
              title: '禁止搬运与盗图',
              body: '发布他人作品必须获得作者本人明确授权，并注明出处。未经授权的转载、二改都构成侵权。',
            },
            {
              title: '禁止将画作截图外传',
              body: '未经作者同意，不得把站内画作截图、保存或转发到其他网站、群聊和社交平台。',
            },
            {
              title: '禁止描图与抄袭',
              body: '描图、抄袭、未经授权的二改都不被接受。请尊重他人的作品与创作过程。',
            },
            {
              title: '尊重他人，不发布不良言论',
              body: '不攻击、侮辱、歧视或骚扰其他岛民。可以讨论作品，但不要伤害创作者。',
            },
          ],
          footer: '违反以上规则的作品会被移除，账号可能被限制或封禁。举报入口在每幅作品与每条评论旁。',
        },
      };
    },
    { public: true, allowBanned: true },
  );

  post(
    '/api/auth/register',
    async (ctx) => {
      if (ctx.store.settings.registrationOpen === false) {
        throw new ApiError(403, '当前暂停开放注册，请稍后再来。', 'closed');
      }
      const username = validate.username(ctx.body.username);
      const nickname = validate.nickname(ctx.body.nickname);
      const password = validate.password(ctx.body.password);
      const bucket = rateLimit.check(`register:ip:${ctx.ip}`, 12, 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '注册太频繁了，请稍后再试。', 'rate_limit');
      if (nameKey(username) === nameKey(nickname)) {
        throw new ApiError(400, '昵称不能与账号相同，请换一个展示名。', 'nickname_same');
      }
      const usernameConflict = findUsernameConflict(ctx.store, username);
      if (usernameConflict) {
        throw new ApiError(409, identityMessage('username', usernameConflict), 'username_exists');
      }
      const nicknameConflict = findNicknameConflict(ctx.store, nickname);
      if (nicknameConflict) {
        throw new ApiError(409, identityMessage('nickname', nicknameConflict), 'nickname_exists');
      }
      const { salt, hash } = hashPassword(password);
      const user = {
        id: ctx.store.nextId('u'),
        username,
        nickname,
        phone: '',
        bio: '',
        passwordSalt: salt,
        passwordHash: hash,
        role: 'pending',
        status: 'active',
        createdAt: nowIso(),
        formalAt: null,
        lastLoginAt: nowIso(),
        lastIp: ctx.ip,
        ipEvents: [{ ip: ctx.ip, at: nowIso() }],
        hue: crypto.randomInt(0, 360),
        demo: false,
        allowMessages: true,
        nicknameHistory: [],
        bannedReason: '',
        bannedAt: null,
      };
      ctx.store.db.users.push(user);
      ctx.store.addNotification(
        user.id,
        'welcome',
        '欢迎来到初屿',
        `从今天开始，累计 ${config.constants.checkinDays} 天上传你的绘画记录，由审核团队逐幅查看。打卡可以间断，七天后正式登岛。`,
        '#/studio',
      );
      ctx.store.addNotification(
        'u_admin',
        'new_user',
        '新的预备岛民',
        `@${username}（${nickname}）刚刚注册，等待第一幅打卡。`,
        '#/admin',
      );
      ctx.store.audit(user, 'register', 'user', user.id, `用户名 @${username} 注册为预备岛民`, ctx.ip);
      createSession(ctx.store, user, ctx.req, ctx.res);
      ctx.store.save();
      return { ...mePayload(ctx.store, user), status: 201 };
    },
    { public: true },
  );

  post(
    '/api/auth/login',
    async (ctx) => {
      const identifier = String(ctx.body.username || ctx.body.identifier || ctx.body.phone || '')
        .trim()
        .normalize('NFKC');
      const password = String(ctx.body.password || '');
      if (!identifier || identifier.length > 64) {
        throw new ApiError(400, '请输入账号。', 'username');
      }
      const ipBucket = rateLimit.check(`login:ip:${ctx.ip}`, 120, 10 * 60 * 1000);
      if (!ipBucket.allowed) throw new ApiError(429, '尝试次数过多，请稍后再试。', 'rate_limit');

      const user =
        ctx.store.userByUsername(identifier) ||
        (/^1[3-9]\d{9}$/.test(identifier) ? ctx.store.userByPhone(identifier) : null);
      if (!user) {
        verifyPassword(password, DUMMY.salt, DUMMY.hash);
        const userBucket = rateLimit.check(`login:user:${identifier.toLowerCase()}`, 10, 10 * 60 * 1000);
        if (!userBucket.allowed) {
          throw new ApiError(429, '该账号尝试次数过多，请 10 分钟后再试。', 'rate_limit');
        }
        throw new ApiError(401, '账号或密码不正确。请确认登录用的是注册账号（不是昵称）。', 'credentials');
      }
      if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
        const userBucket = rateLimit.check(`login:user:${identifier.toLowerCase()}`, 10, 10 * 60 * 1000);
        if (!userBucket.allowed) {
          throw new ApiError(429, '该账号尝试次数过多，请 10 分钟后再试。', 'rate_limit');
        }
        throw new ApiError(401, '账号或密码不正确。请确认登录用的是注册账号（不是昵称），密码区分大小写。', 'credentials');
      }
      // 只有密码正确后才清空失败计数，避免把之前的失败次数带到下一次成功登录。
      rateLimit.reset(`login:user:${identifier.toLowerCase()}`);
      if (user.isNpc) {
        throw new ApiError(403, 'NPC 账号只能由屿主代为使用，不能直接登录。', 'npc_login');
      }
      if (releaseExpiredExecutions(ctx.store)) ctx.store.save();
      const banned = user.status === 'banned';
      if (!banned) {
        // 登录时也执行一次闲置审核员降级检查。
        domain.sweepInactiveModerators(ctx.store);
        const { trackIp } = require('../auth');
        const guard = await trackIp(ctx.store, user, ctx.req);
        if (guard.banned) {
          ctx.store.save();
          throw new ApiError(403, user.bannedReason, 'banned');
        }
      }
      user.lastLoginAt = nowIso();
      user.lastIp = ctx.ip;
      createSession(ctx.store, user, ctx.req, ctx.res);
      ctx.store.audit(
        user,
        banned ? 'login_banned' : 'login',
        'user',
        user.id,
        banned ? '封禁账号登录查看封禁信息与申诉' : '登录成功',
        ctx.ip,
      );
      ctx.store.save();
      return mePayload(ctx.store, user);
    },
    { public: true },
  );

  post(
    '/api/auth/forgot-password/verify',
    async (ctx) => {
      const username = String(ctx.body.username || '').trim().toLowerCase();
      const nickname = String(ctx.body.nickname || '').trim().normalize('NFKC');
      if (!username || !nickname) {
        throw new ApiError(400, '请填写账号和昵称。', 'identity');
      }
      const ipBucket = rateLimit.check(`forgot-verify:ip:${ctx.ip}`, 20, 60 * 60 * 1000);
      const userBucket = rateLimit.check(`forgot-verify:user:${username}`, 8, 60 * 60 * 1000);
      if (!ipBucket.allowed || !userBucket.allowed) {
        throw new ApiError(429, '尝试次数过多，请稍后再试。', 'rate_limit');
      }
      const user = ctx.store.userByUsername(username);
      if (!user || user.isNpc || user.nickname.trim().normalize('NFKC') !== nickname) {
        throw new ApiError(400, '账号或昵称不匹配。', 'identity_mismatch');
      }
      if (user.status !== 'active') {
        throw new ApiError(403, user.bannedReason || '账号已被限制，请联系屿主。', 'banned');
      }
      if (user.role === 'admin') {
        throw new ApiError(403, '屿主账号不能通过忘记密码重置，请登录后在账号设置中修改密码。', 'forgot_forbidden');
      }
      const token = crypto.randomBytes(24).toString('base64url');
      user.passwordResetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
      user.passwordResetExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      user.passwordResetRequestedAt = nowIso();
      ctx.store.audit(user, 'forgot_password_verify', 'user', user.id, '验证账号和昵称找回密码', ctx.ip);
      ctx.store.save();
      return {
        ok: true,
        resetToken: token,
        expiresAt: user.passwordResetExpiresAt,
        expiresInMinutes: 10,
      };
    },
    { public: true },
  );

  post(
    '/api/auth/forgot-password/reset',
    async (ctx) => {
      const rawToken = String(ctx.body.token || '').trim();
      if (!rawToken) throw new ApiError(400, '重置凭证无效。', 'reset_invalid');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const user = Object.values(ctx.store.db.users).find(
        (item) => item.passwordResetTokenHash && item.passwordResetTokenHash === tokenHash,
      );
      if (!user) throw new ApiError(400, '重置凭证无效，请重新验证账号和昵称。', 'reset_invalid');
      if (!user.passwordResetExpiresAt || Date.parse(user.passwordResetExpiresAt) <= Date.now()) {
        delete user.passwordResetTokenHash;
        delete user.passwordResetExpiresAt;
        ctx.store.save();
        throw new ApiError(400, '重置凭证已过期，请重新验证账号和昵称。', 'reset_expired');
      }
      if (user.isNpc || user.status !== 'active') {
        throw new ApiError(403, '这个账号当前不能重置密码。', 'account_unavailable');
      }
      if (user.role === 'admin') {
        throw new ApiError(403, '屿主账号不能通过忘记密码重置，请登录后在账号设置中修改密码。', 'forgot_forbidden');
      }
      const password = validate.password(ctx.body.password);
      const { salt, hash } = hashPassword(password);
      user.passwordSalt = salt;
      user.passwordHash = hash;
      delete user.passwordResetTokenHash;
      delete user.passwordResetExpiresAt;
      for (const [sessionToken, session] of Object.entries(ctx.store.db.sessions || {})) {
        if (session.userId === user.id) delete ctx.store.db.sessions[sessionToken];
      }
      user.lastLoginAt = nowIso();
      user.lastIp = ctx.ip;
      createSession(ctx.store, user, ctx.req, ctx.res);
      ctx.store.audit(user, 'forgot_password_reset', 'user', user.id, '验证账号和昵称后重置密码', ctx.ip);
      ctx.store.save();
      return { ...mePayload(ctx.store, user), message: '密码已重置。' };
    },
    { public: true },
  );

  post(
    '/api/auth/logout',
    async (ctx) => {
      destroySession(ctx.store, ctx.req, ctx.res);
      return { ok: true };
    },
    { allowBanned: true },
  );

  get(
    '/api/auth/me',
    async (ctx) => {
      return mePayload(ctx.store, ctx.user);
    },
    { allowBanned: true },
  );

  patch('/api/auth/profile', async (ctx) => {
    const nickname = validate.nickname(ctx.body.nickname);
    const bio = validate.text(ctx.body.bio, { max: 160, label: '简介' });
    if (nickname !== ctx.user.nickname) {
      const conflict = findNicknameConflict(ctx.store, nickname, { excludeId: ctx.user.id });
      if (conflict) {
        throw new ApiError(409, identityMessage('nickname', conflict), 'nickname_exists');
      }
      const previousNickname = ctx.user.nickname;
      ctx.user.nickname = nickname;
      reserveNickname(ctx.user, previousNickname);
    }
    ctx.user.bio = bio;
    ctx.store.save();
    return {
      ok: true,
      user: publicUser(ctx.user, ctx.user),
      message: '资料已保存。账号不变，新昵称立即生效。',
    };
  });

  post('/api/auth/password', async (ctx) => {
    const current = String(ctx.body.current || '');
    const next = validate.password(ctx.body.next);
    if (!verifyPassword(current, ctx.user.passwordSalt, ctx.user.passwordHash)) {
      throw new ApiError(400, '当前密码不正确。', 'password');
    }
    if (current === next) throw new ApiError(400, '新密码不能与当前密码相同。', 'password');
    const { salt, hash } = hashPassword(next);
    ctx.user.passwordSalt = salt;
    ctx.user.passwordHash = hash;
    const cookies = parseCookies(ctx.req.headers.cookie);
    const currentToken = cookies[SESSION_COOKIE];
    for (const [token, session] of Object.entries(ctx.store.db.sessions)) {
      if (session.userId === ctx.user.id && token !== currentToken) delete ctx.store.db.sessions[token];
    }
    ctx.store.audit(ctx.user, 'change_password', 'user', ctx.user.id, '修改密码', ctx.ip);
    ctx.store.save();
    return { ok: true, message: '密码已更新，其他设备上的登录已退出。' };
  });
}

module.exports = { registerAuthRoutes, mePayload };
