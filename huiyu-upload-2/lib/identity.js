'use strict';

/** 昵称改名后保留旧名的天数，防止别人立刻冒用。 */
const NICKNAME_RESERVE_DAYS = 30;
const RESERVE_MS = NICKNAME_RESERVE_DAYS * 86400000;

function normalizeName(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameKey(value) {
  return normalizeName(value).toLowerCase();
}

function recentFormerNames(user, now = Date.now()) {
  if (!user || !Array.isArray(user.nicknameHistory)) return [];
  return user.nicknameHistory.filter((entry) => {
    const at = new Date(entry.releasedAt).getTime();
    return Number.isFinite(at) && now - at < RESERVE_MS;
  });
}

/**
 * 账号（username）不可变，昵称（nickname）可改但唯一。
 * 两套名字互相不可撞名，避免用展示名冒充账号。
 */
function findUsernameConflict(store, username, { excludeId = '' } = {}) {
  const needle = nameKey(username);
  if (!needle) return null;
  for (const user of store.db.users) {
    if (user.id === excludeId) continue;
    if (nameKey(user.username) === needle) return { user, reason: 'username' };
    if (nameKey(user.nickname) === needle) return { user, reason: 'nickname' };
    if (recentFormerNames(user).some((entry) => nameKey(entry.name) === needle)) {
      return { user, reason: 'reserved' };
    }
  }
  return null;
}

function findNicknameConflict(store, nickname, { excludeId = '' } = {}) {
  const needle = nameKey(nickname);
  if (!needle) return null;
  for (const user of store.db.users) {
    // 昵称不能与任何账号相同，包括自己的账号。
    if (nameKey(user.username) === needle) return { user, reason: 'username' };
    if (user.id === excludeId) continue;
    if (nameKey(user.nickname) === needle) return { user, reason: 'nickname' };
    if (recentFormerNames(user).some((entry) => nameKey(entry.name) === needle)) {
      return { user, reason: 'reserved' };
    }
  }
  return null;
}

function identityMessage(field, conflict) {
  if (!conflict) return '';
  if (field === 'username') {
    if (conflict.reason === 'nickname') return '这个账号名已被其他人的昵称占用，请换一个。';
    if (conflict.reason === 'reserved') return '这个名字刚被其他岛民使用并保留中，请换一个。';
    return '这个账号已经被注册了，换一个试试。';
  }
  if (conflict.reason === 'username') return '昵称不能与任何人的账号相同，请换一个。';
  if (conflict.reason === 'reserved') return '这个昵称刚被其他岛民使用并保留中，请换一个。';
  return '这个昵称已经被使用了，换一个试试。';
}

function reserveNickname(user, oldNickname) {
  if (!oldNickname || nameKey(oldNickname) === nameKey(user.nickname)) return;
  user.nicknameHistory = Array.isArray(user.nicknameHistory) ? user.nicknameHistory : [];
  user.nicknameHistory.push({ name: oldNickname, releasedAt: new Date().toISOString() });
  if (user.nicknameHistory.length > 12) {
    user.nicknameHistory = user.nicknameHistory.slice(-12);
  }
}

module.exports = {
  NICKNAME_RESERVE_DAYS,
  normalizeName,
  nameKey,
  findUsernameConflict,
  findNicknameConflict,
  identityMessage,
  reserveNickname,
};
