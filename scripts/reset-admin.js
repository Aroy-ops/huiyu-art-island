'use strict';

/**
 * 重置屿主密码。
 * 用法：node scripts/reset-admin.js "新密码"
 * 可通过 HUIYU_DATA_DIR 指向其他数据目录。
 */

const path = require('node:path');
process.env.HUIYU_DATA_DIR = process.env.HUIYU_DATA_DIR || path.join(__dirname, '..', 'data');

const { getStore } = require('../lib/store');
const { hashPassword } = require('../lib/passwords');

const password = process.argv[2] || process.env.HUIYU_NEW_PASSWORD || '';
if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.error('新密码至少 8 位，并且同时包含字母和数字。');
  process.exit(1);
}

const store = getStore();
const admin = store.db.users.find((user) => user.role === 'admin');
if (!admin) {
  console.error('没有找到屿主账号。');
  process.exit(1);
}
const { salt, hash } = hashPassword(password);
admin.passwordSalt = salt;
admin.passwordHash = hash;
for (const [token, session] of Object.entries(store.db.sessions)) {
  if (session.userId === admin.id) delete store.db.sessions[token];
}
store.audit(null, 'reset_admin_password', 'user', admin.id, '通过脚本重置屿主密码', 'local');
store.save();
console.log(`屿主 ${admin.nickname}（@${admin.username}）的密码已重置，所有旧会话已退出。`);
