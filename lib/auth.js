'use strict';

const crypto = require('node:crypto');
const config = require('./config');
const { getClientIp, serializeCookie, parseCookies } = require('./http');
const { nowIso } = require('./time');
const { lookupIp } = require('./geo');
const { assessIpEvents } = require('./ipguard');
const { releaseExpiredExecutions } = require('./executions');
const { setBan } = require('./bans');

const SESSION_COOKIE = 'huiyu_session';

function createSession(store, user, req, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const maxAge = config.sessionDays * 86400;
  const now = Date.now();
  store.db.sessions[token] = {
    userId: user.id,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + maxAge * 1000).toISOString(),
    ip: getClientIp(req),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    lastSeenAt: new Date(now).toISOString(),
  };
  // 单账号最多保留 8 个有效会话
  const tokens = Object.entries(store.db.sessions)
    .filter(([, session]) => session.userId === user.id)
    .sort((a, b) => new Date(a[1].createdAt) - new Date(b[1].createdAt));
  while (tokens.length > 8) {
    const [oldToken] = tokens.shift();
    delete store.db.sessions[oldToken];
  }
  res.setHeader(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, token, {
      maxAge,
      secure: config.cookieSecure,
      httpOnly: true,
      sameSite: 'Lax',
    }),
  );
  return token;
}

function destroySession(store, req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (token && store.db.sessions[token]) {
    delete store.db.sessions[token];
    store.save();
  }
  res.setHeader(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, '', { maxAge: 0, secure: config.cookieSecure, httpOnly: true }),
  );
}

function userFromRequest(store, req, options = {}) {
  if (releaseExpiredExecutions(store)) store.save();
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = store.db.sessions[token];
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    delete store.db.sessions[token];
    return null;
  }
  let user = store.userById(session.userId);
  if (!user || (user.status !== 'active' && !options.allowBanned)) return null;
  if (session.actAsNpcId) {
    const npc = store.userById(session.actAsNpcId);
    if (user.role === 'admin' && npc && npc.isNpc && npc.status === 'active') {
      user = npc;
    } else {
      delete session.actAsNpcId;
    }
  }
  session.lastSeenAt = nowIso();
  return user;
}

function expireStaleSessions(store) {
  const now = Date.now();
  let changed = false;
  for (const [token, session] of Object.entries(store.db.sessions || {})) {
    if (new Date(session.expiresAt).getTime() <= now) {
      delete store.db.sessions[token];
      changed = true;
    }
  }
  return changed;
}

function publicUser(user, viewer = null) {
  if (!user) return null;
  const isSelf = viewer && viewer.id === user.id;
  const isAdmin = viewer && viewer.role === 'admin';
  return {
    id: user.id,
    // 登录账号只给本人和管理员；其他人只能看到展示昵称。
    username: isSelf || isAdmin ? user.username || '' : '',
    nickname: user.nickname,
    bio: user.bio || '',
    role: user.role,
    positions: Array.isArray(user.positions) ? user.positions.slice() : [],
    status: user.status,
    hue: Number.isFinite(user.hue) ? user.hue : 14,
    avatar: user.avatar || '',
    createdAt: user.createdAt,
    formalAt: user.formalAt || null,
    moderatorAt: user.moderatorAt || null,
    demo: Boolean(user.demo),
    isNpc: Boolean(user.isNpc),
    phone: isSelf || isAdmin ? user.phone : undefined,
    maskedPhone: user.phone ? maskPhone(user.phone) : '',
    lastLoginAt: isAdmin || isSelf ? user.lastLoginAt : undefined,
    bannedReason: isAdmin || isSelf ? user.bannedReason || '' : undefined,
    bannedAt: isAdmin || isSelf ? user.bannedAt || null : undefined,
    bannedByName: isAdmin || isSelf ? user.bannedByName || '' : undefined,
    bannedByRole: isAdmin || isSelf ? user.bannedByRole || '' : undefined,
    banUntil: isAdmin || isSelf ? user.banUntil || null : undefined,
    allowMessages: isAdmin || isSelf ? user.allowMessages !== false : undefined,
    hideWorks: Boolean(user.hideWorks),
    pardoned: Boolean(user.pardoned),
  };
}

function maskPhone(phone) {
  if (!phone || phone.length < 7) return '';
  return `${phone.slice(0, 3)} **** ${phone.slice(-4)}`;
}

function rolesAtLeast(role, required) {
  const rank = { pending: 0, member: 1, moderator: 2, teacher: 2, lord: 3, chancellor: 4, admin: 5 };
  return (rank[role] ?? -1) >= (rank[required] ?? 99);
}

function roleLabel(role) {
  return { pending: '预备岛民', member: '岛民', moderator: '审核员', teacher: '教师', lord: '封臣', chancellor: '宰相', admin: '屿主' }[role] || role;
}

/**
 * 记录登录/访问 IP。短时间出现多个不同 IP 时按规则封禁。
 * 返回 { banned, changed }，changed 表示数据是否需要落盘。
 */
async function trackIp(store, user, req) {
  const ip = getClientIp(req);
  if (!ip) return { banned: false, changed: false };
  const settings = store.settings;
  // 屿主账号永远不参与 IP 自动封禁，避免把自己锁在岛外。
  if (user.role === 'admin') {
    return { banned: false, changed: false };
  }
  // 默认关闭自动封禁；只有屿主明确开启，并且满足跨省/不可能移动条件才会封。
  if (settings.ipAutoBan !== true) {
    user.lastIp = ip;
    return { banned: false, changed: false };
  }
  const now = Date.now();
  const windowMs = Math.max(1, Number(settings.ipWindowMinutes) || 5) * 60000;
  const events = (user.ipEvents || []).filter((event) => now - new Date(event.at).getTime() <= windowMs);
  const existing = events.find((event) => event.ip === ip);
  let changed = false;
  if (!existing) {
    const geo = await lookupIp(ip);
    events.push({ ip, at: new Date(now).toISOString(), geo });
    user.ipEvents = events.slice(-20);
    changed = true;
  } else if (!existing.geo) {
    const geo = await lookupIp(ip);
    if (geo) {
      existing.geo = geo;
      changed = true;
    }
  }
  user.lastIp = ip;

  const verdict = assessIpEvents(events, {
    ipDistinctLimit: settings.ipDistinctLimit,
    ipMinDistanceKm: config.ipMinDistanceKm,
    ipMaxSpeedKmh: config.ipMaxSpeedKmh,
  });
  if (verdict.ban) {
    setBan(user, { reason: `${verdict.reason}账号已被自动封禁。` });
    user.ipEvents = [];
    for (const [token, session] of Object.entries(store.db.sessions)) {
      if (session.userId === user.id) delete store.db.sessions[token];
    }
    store.addNotification(user.id, 'ban', '账号已被封禁', user.bannedReason, '');
    store.audit(user, 'ip_auto_ban', 'user', user.id, user.bannedReason, ip);
    store.save();
    return { banned: true, changed: true };
  }
  return { banned: false, changed };
}

module.exports = {
  SESSION_COOKIE,
  createSession,
  destroySession,
  userFromRequest,
  expireStaleSessions,
  publicUser,
  maskPhone,
  rolesAtLeast,
  roleLabel,
  trackIp,
};
