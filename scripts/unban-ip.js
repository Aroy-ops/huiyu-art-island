'use strict';

/**
 * 解除所有“IP 快速变动”误封，并临时放宽自动封禁阈值。
 * 用法：node scripts/unban-ip.js
 * 恢复严格模式：在管理后台把“5 分钟内 IP 数上限”改回 3。
 */

const path = require('node:path');
process.env.HUIYU_DATA_DIR = process.env.HUIYU_DATA_DIR || path.join(__dirname, '..', 'data');

const { getStore } = require('../lib/store');

const store = getStore();
let count = 0;
for (const user of store.db.users) {
  if (user.status === 'banned' && /IP|快速变动|自动封禁|跨省/.test(user.bannedReason || '')) {
    user.status = 'active';
    user.bannedAt = null;
    user.bannedReason = '';
    user.ipEvents = [];
    count += 1;
    for (const [token, session] of Object.entries(store.db.sessions)) {
      if (session.userId === user.id) delete store.db.sessions[token];
    }
  }
}
store.settings.ipAutoBan = false;
store.settings.ipDistinctLimit = 10;
store.settings.ipWindowMinutes = 1;
store.settings.exemptAdminFromIpBan = true;
store.audit(null, 'unban_ip_script', 'system', 'ip_guard', `解除 ${count} 个 IP 误封，并关闭自动封禁`, 'script');
store.save();
console.log(`已解除 ${count} 个 IP 误封，并关闭 IP 自动封禁。`);
console.log('需要时可在管理后台手动重新开启。');
