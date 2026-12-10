'use strict';

process.env.HUIYU_DATA_DIR = process.env.HUIYU_DATA_DIR || require('node:path').join(__dirname, '..', '.tmp', 'formal-data');

const { getStore } = require('../lib/store');
const { hashPassword } = require('../lib/passwords');
const { dayKey, addDays, nowIso } = require('../lib/time');

const store = getStore();
const db = store.db;

const existing = db.users.find((user) => user.username === 'linxiaoman');
if (existing) {
  console.log('fixture already exists');
  process.exit(0);
}

const { salt, hash } = hashPassword('Test12345');
const user = {
  id: 'u_formal_fixture',
  username: 'linxiaoman',
  phone: '',
  nickname: '林小满',
  bio: '画一些安静的日常。',
  passwordSalt: salt,
  passwordHash: hash,
  role: 'pending',
  status: 'active',
  createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
  formalAt: null,
  lastLoginAt: new Date().toISOString(),
  lastIp: '127.0.0.1',
  ipEvents: [],
  hue: 156,
  demo: false,
  bannedReason: '',
  bannedAt: null,
};
db.users.push(user);

const today = dayKey();
const checkinIds = [];
const notes = [
  '第一天的草稿，先把想画的房间搭出来。',
  '试了一下窗边的光，还是有点灰。',
  '把花瓶画歪了，但颜色意外地好看。',
  '今天只画了一颗橘子。',
  '给信封加上朱砂色的封蜡。',
  '重新排了一次构图，桌子压低一点更安静。',
  '试着不画轮廓，只铺色块。',
  '补了墙上的那幅小画。',
  '把影子加深，房间终于有了下午的感觉。',
  '最后一遍收拾边缘。十天结束了，有点舍不得。',
];
for (let index = 0; index < 10; index += 1) {
  const key = addDays(today, -(9 - index));
  const id = `c_fixture_${index + 1}`;
  checkinIds.push(id);
  db.checkins.push({
    id,
    userId: user.id,
    dayKey: key,
    seq: index + 1,
    image: `/demo/art-${(index % 8) + 1}.jpg`,
    note: notes[index],
    status: 'approved',
    createdAt: `${key}T10:00:00.000Z`,
    submittedAt: `${key}T10:00:00.000Z`,
    reviewedAt: `${key}T12:00:00.000Z`,
    reviewerId: 'u_admin',
    reviewerName: '屿主',
    reviewNote: '继续。',
  });
}

db.applications.push({
  id: store.nextId('a'),
  type: 'formal',
  userId: user.id,
  status: 'pending',
  checkinIds,
  note: '',
  reviewerId: null,
  reviewerName: '',
  reviewNote: '',
  createdAt: nowIso(),
  reviewedAt: null,
});

store.addNotification(
  user.id,
  'formal_submitted',
  '十日淬炼已完成',
  '你的十幅打卡作品已全部通过，转正申请已送入审核台。',
  '#/studio',
);
store.addNotification(
  'u_admin',
  'formal_pending',
  '有新的转正申请',
  '林小满 已完成十日打卡，等待转正审核。',
  '#/review?tab=formal',
);
store.save();
console.log('fixture created: @linxiaoman / Test12345');
