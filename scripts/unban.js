'use strict';

/**
 * 手动解除某个用户名的封禁。
 * 用法：node scripts/unban.js yuzhu
 */

const path = require('node:path');
process.env.HUIYU_DATA_DIR = process.env.HUIYU_DATA_DIR || path.join(__dirname, '..', 'data');

const { getStore } = require('../lib/store');

const username = String(process.argv[2] || '').trim().toLowerCase();
if (!username) {
  console.error('用法：node scripts/unban.js <用户名>');
  process.exit(1);
}

const store = getStore();
const user = store.userByUsername(username);
if (!user) {
  console.error('没有找到这个用户名。');
  process.exit(1);
}
user.status = 'active';
user.bannedAt = null;
user.bannedReason = '';
user.ipEvents = [];
for (const [token, session] of Object.entries(store.db.sessions)) {
  if (session.userId === user.id) delete store.db.sessions[token];
}
store.audit(null, 'manual_unban', 'user', user.id, `脚本解除 @${user.username} 的封禁`, 'local');
store.save();
console.log(`@${user.username}（${user.nickname}）已解除封禁。`);
