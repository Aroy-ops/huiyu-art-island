'use strict';

const crypto = require('node:crypto');
const { hashPassword } = require('./passwords');

const DEMO_USERS = [
  {
    id: 'u_demo_1',
    username: 'chimo',
    nickname: '迟墨',
    bio: '画海，也画睡不着的时候。',
    hue: 188,
  },
  {
    id: 'u_demo_2',
    username: 'nanyu',
    nickname: '南屿',
    bio: '在灯塔与旧码头之间反复横跳。',
    hue: 24,
  },
  {
    id: 'u_demo_3',
    username: 'atai',
    nickname: '阿苔',
    bio: '静物、植物和一切慢的东西。',
    hue: 104,
  },
];

const DEMO_POSTS = [
  {
    id: 'p_demo_1',
    userId: 'u_demo_1',
    title: '潮汐来信',
    category: 'fanart',
    description: '给喜欢的角色画的一张海边黄昏。信没寄出，潮水先替她读了一遍。',
    tags: ['海边', '黄昏', '角色同人'],
    image: '/demo/art-1.jpg',
    daysAgo: 3,
  },
  {
    id: 'p_demo_2',
    userId: 'u_demo_1',
    title: '夜航星',
    category: 'fanart',
    description: '深夜的甲板、罗盘和一整片没有边际的蓝。',
    tags: ['夜空', '航行'],
    image: '/demo/art-2.jpg',
    daysAgo: 9,
  },
  {
    id: 'p_demo_3',
    userId: 'u_demo_2',
    title: '雾中灯塔',
    category: 'art',
    description: '雾把世界擦成一张灰纸，只有灯塔还留着一点暖色。',
    tags: ['风景', '灯塔', '厚涂'],
    image: '/demo/art-3.jpg',
    daysAgo: 5,
  },
  {
    id: 'p_demo_4',
    userId: 'u_demo_2',
    title: '第七码头',
    category: 'oc',
    description: '第七码头只在退潮时出现。她在那等了三年，等一艘没有编号的船。',
    tags: ['原创角色', '码头', '叙事'],
    image: '/demo/art-4.jpg',
    daysAgo: 12,
  },
  {
    id: 'p_demo_5',
    userId: 'u_demo_3',
    title: '静物：橘子与旧信',
    category: 'art',
    description: '午后三点的光，橘子皮的气味，和一封不必回的信。',
    tags: ['静物', '油画感', '暖光'],
    image: '/demo/art-5.jpg',
    daysAgo: 2,
  },
  {
    id: 'p_demo_6',
    userId: 'u_demo_3',
    title: '小满的夏天',
    category: 'oc',
    description: '小满说，夏天是从第一口冰镇西瓜开始的。',
    tags: ['原创角色', '夏日', '少女'],
    image: '/demo/art-6.jpg',
    daysAgo: 7,
  },
  {
    id: 'p_demo_7',
    userId: 'u_demo_2',
    title: '纸鸢',
    category: 'art',
    description: '线在手里，风在很远的地方。',
    tags: ['纸鸢', '天空', '写意'],
    image: '/demo/art-7.jpg',
    daysAgo: 16,
  },
  {
    id: 'p_demo_8',
    userId: 'u_demo_3',
    title: '银河修理铺',
    category: 'oc',
    description: '铺子修一切坏掉的东西：怀表、收音机，以及一小段银河。',
    tags: ['原创角色', '奇幻', '店铺'],
    image: '/demo/art-8.jpg',
    daysAgo: 21,
  },
];

function daysAgoIso(days, hour = 12) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, 30, 0, 0);
  return date.toISOString();
}

function createSeed(db, config) {
  const now = new Date().toISOString();
  const adminSalt = crypto.randomBytes(16).toString('hex');
  const adminHash = hashPassword(config.admin.password, adminSalt);

  db.meta.demoSeed = true;
  db.users.push({
    id: 'u_admin',
    username: config.admin.username,
    nickname: config.admin.nickname,
    phone: '',
    bio: '守岛的人。看画，也看每一封上岛申请。',
    passwordSalt: adminSalt,
    passwordHash: adminHash.hash,
    role: 'admin',
    status: 'active',
    createdAt: daysAgoIso(365),
    formalAt: daysAgoIso(365),
    lastLoginAt: now,
    lastIp: '',
    ipEvents: [],
    hue: 8,
    demo: false,
    bannedReason: '',
    bannedAt: null,
  });

  for (const demo of DEMO_USERS) {
    const salt = crypto.randomBytes(16).toString('hex');
    const password = crypto.randomBytes(24).toString('base64url');
    const hash = hashPassword(password, salt);
    db.users.push({
      id: demo.id,
      username: demo.username,
      phone: '',
      nickname: demo.nickname,
      bio: demo.bio,
      passwordSalt: salt,
      passwordHash: hash.hash,
      role: 'member',
      status: 'active',
      createdAt: daysAgoIso(120),
      formalAt: daysAgoIso(110),
      lastLoginAt: daysAgoIso(2),
      lastIp: '',
      ipEvents: [],
      hue: demo.hue,
      demo: true,
      bannedReason: '',
      bannedAt: null,
    });
  }

  for (const post of DEMO_POSTS) {
    db.posts.push({
      id: post.id,
      userId: post.userId,
      title: post.title,
      category: post.category,
      description: post.description,
      tags: post.tags,
      image: post.image,
      status: 'approved',
      createdAt: daysAgoIso(post.daysAgo),
      submittedAt: daysAgoIso(post.daysAgo),
      reviewedAt: daysAgoIso(Math.max(0, post.daysAgo - 1)),
      reviewerId: 'u_admin',
      reviewerName: '屿主',
      reviewNote: '',
      demo: true,
    });
  }

  const tagNames = [...new Set(DEMO_POSTS.flatMap((post) => post.tags))];
  tagNames.forEach((name, index) => {
    db.tags.push({
      id: `t_demo_${index + 1}`,
      name,
      description: '',
      createdBy: 'u_admin',
      createdAt: daysAgoIso(90),
      demo: true,
    });
  });

  db.events.push({
    id: 'e_demo_1',
    title: '冬日小画展：窗边的光',
    description:
      '画一画冬天里让你觉得暖的那束光。窗台、台灯、炉火，或者一个人。活动期间发布作品时，在标签里加上「窗边的光」即可参加。',
    cover: '/demo/art-5.jpg',
    startDate: '2026-12-20',
    endDate: '2027-01-20',
    status: 'approved',
    createdBy: 'u_admin',
    reviewedBy: 'u_admin',
    reviewerName: '屿主',
    reviewNote: '',
    createdAt: daysAgoIso(7),
    reviewedAt: daysAgoIso(6),
    demo: true,
  });

  db.counters.p = DEMO_POSTS.length;
  db.counters.u = DEMO_USERS.length;
  db.counters.t = tagNames.length;
  db.counters.ev = 1;
  db.audit.push({
    id: 'audit_seed',
    actorId: 'u_admin',
    actorName: '屿主',
    action: 'seed',
    targetType: 'site',
    targetId: '',
    detail: '绘屿初始化，创建示例作品与管理员账号。',
    ip: 'local',
    createdAt: now,
  });
}

module.exports = { createSeed, DEMO_POSTS, DEMO_USERS };
