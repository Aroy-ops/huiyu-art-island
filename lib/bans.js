'use strict';

const { nowIso } = require('./time');

function setBan(user, { by = null, reason = '违反初屿社区规则。', at = nowIso(), until = null } = {}) {
  user.status = 'banned';
  user.bannedAt = at;
  user.bannedReason = reason;
  user.bannedById = by && by.id ? by.id : 'system';
  user.bannedByName = by && by.nickname ? by.nickname : '系统自动检测';
  user.bannedByRole = by && by.role ? by.role : 'system';
  if (until) user.banUntil = until;
}

function banInfo(store, user) {
  if (!user) return null;
  let byId = user.bannedById || '';
  let byName = user.bannedByName || '';
  let byRole = user.bannedByRole || '';
  if (!byName && store && Array.isArray(store.db.audit)) {
    const entry = store.db.audit.find(
      (item) =>
        item.targetType === 'user' &&
        item.targetId === user.id &&
        ['ban_user', 'ip_auto_ban', 'execution_create', 'report_resolve'].includes(item.action),
    );
    if (entry) {
      byId = entry.actorId || '';
      byName = entry.actorName || '';
      if (byId) {
        const actor = store.userById(byId);
        byRole = actor ? actor.role : byRole;
      }
    }
  }
  return {
    reason: user.bannedReason || '',
    at: user.bannedAt || null,
    until: user.banUntil || null,
    byId: byId || 'system',
    byName: byName || '系统自动检测',
    byRole: byRole || 'system',
  };
}

function clearBan(user) {
  user.status = 'active';
  user.bannedAt = null;
  user.bannedReason = '';
  user.banUntil = null;
  user.executionId = null;
}

module.exports = { setBan, banInfo, clearBan };
