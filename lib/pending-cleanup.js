'use strict';

const { removeUserEverywhere } = require('./expel');

function cleanupUnstartedPending(store, now = Date.now()) {
  if (!store || !store.settings || store.settings.autoPurgeUnstartedPending !== true) return 0;
  const days = Math.max(1, Number(store.settings.unstartedPendingDays) || 30);
  const cutoff = now - days * 86400000;
  const checkedInUsers = new Set((store.db.checkins || []).map((checkin) => checkin.userId));
  const targets = (store.db.users || []).filter((user) => {
    if (!user || user.role !== 'pending' || user.status !== 'active' || user.isNpc) return false;
    if (Array.isArray(user.positions) && user.positions.length) return false;
    if (user.pardoned || checkedInUsers.has(user.id)) return false;
    const createdAt = new Date(user.createdAt).getTime();
    return Number.isFinite(createdAt) && createdAt <= cutoff;
  });
  for (const user of targets) {
    store.audit(
      null,
      'auto_purge_unstarted_pending',
      'user',
      user.id,
      `注册满 ${days} 天从未开始打卡，自动清除预备岛民账号与数据`,
      'system',
    );
    removeUserEverywhere(store, user);
  }
  return targets.length;
}

module.exports = { cleanupUnstartedPending };
