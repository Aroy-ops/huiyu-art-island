'use strict';

const { nowIso } = require('./time');

function clearUserBan(user) {
  user.status = 'active';
  user.bannedAt = null;
  user.bannedReason = '';
  user.banUntil = null;
  user.executionId = null;
}

function releaseExpiredExecutions(store) {
  const now = Date.now();
  let changed = false;
  for (const execution of store.db.executions || []) {
    if (execution.status !== 'active') continue;
    if (new Date(execution.releaseAt).getTime() > now) continue;
    execution.status = 'released';
    execution.releasedAt = nowIso();
    execution.releasedBy = 'system';
    const user = store.userById(execution.userId);
    if (user) {
      clearUserBan(user);
      store.addNotification(
        user.id,
        'execution_released',
        '处刑时间已结束',
        `你的处刑已经结束，账号已恢复。原因：${execution.reason}`,
        '#/',
      );
    }
    store.audit(null, 'execution_release', 'execution', execution.id, '处刑到期，自动解封', 'system');
    changed = true;
  }
  return changed;
}

module.exports = { releaseExpiredExecutions, clearUserBan };
