'use strict';

const assert = require('node:assert');
const domain = require('../lib/domain');
const { dayKey, addDays } = require('../lib/time');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
}

function fakeStore() {
  const db = {
    users: [],
    checkins: [],
    posts: [],
    applications: [],
    notifications: [],
    counters: { c: 0, a: 0, n: 0, p: 0, audit: 0 },
    settings: {
      moderatorInactiveDays: 30,
      ipWindowMinutes: 5,
      ipDistinctLimit: 3,
      exemptAdminFromIpBan: true,
    },
  };
  const store = {
    db,
    settings: db.settings,
    userById: (id) => db.users.find((user) => user.id === id) || null,
    checkinById: (id) => db.checkins.find((item) => item.id === id) || null,
    nextId(prefix) {
      db.counters[prefix] = (db.counters[prefix] || 0) + 1;
      return `${prefix}_${db.counters[prefix]}`;
    },
    addNotification(userId, type, title, body, link) {
      db.notifications.push({ userId, type, title, body, link });
    },
    audit() {},
    save() {},
  };
  return store;
}

function makeUser(overrides = {}) {
  return {
    id: 'u_test',
    nickname: '测试',
    role: 'pending',
    status: 'active',
    createdAt: new Date(Date.now() - 100 * 86400000).toISOString(),
    lastLoginAt: new Date().toISOString(),
    hue: 30,
    ...overrides,
  };
}

function makeCheckins(userId, count, { status = 'approved', endOffset = 0 } = {}) {
  const today = dayKey();
  const list = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const key = addDays(today, -(index + endOffset));
    list.push({
      id: `c_${index + endOffset}`,
      userId,
      dayKey: key,
      seq: count - index,
      image: '/demo/art-1.jpg',
      note: '',
      status,
      createdAt: `${key}T10:00:00.000Z`,
      submittedAt: `${key}T10:00:00.000Z`,
      reviewedAt: null,
      reviewerName: '',
      reviewNote: '',
    });
  }
  return list;
}

console.log('\n绘屿业务规则测试\n');

test('连续十天被识别为完整连续记录', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  store.db.checkins.push(...makeCheckins(user.id, 10));
  const summary = domain.checkinSummary(store, user);
  assert.equal(summary.streak, 10);
  assert.equal(summary.eligibleFormal, true);
});

test('十幅中有一幅待审时不能转正', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  const checkins = makeCheckins(user.id, 10);
  checkins[4].status = 'pending';
  store.db.checkins.push(...checkins);
  assert.equal(domain.formalEligible(store.db.checkins), false);
});

test('十幅中有一幅驳回时不能转正', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  const checkins = makeCheckins(user.id, 10);
  checkins[2].status = 'rejected';
  store.db.checkins.push(...checkins);
  assert.equal(domain.formalEligible(store.db.checkins), false);
});

test('中断一天后连续记录归零', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  const checkins = makeCheckins(user.id, 10);
  checkins.splice(3, 1); // 抽掉中间一天
  store.db.checkins.push(...checkins);
  const run = domain.currentRun(store.db.checkins);
  assert.equal(run.length, 6);
  assert.equal(domain.formalEligible(store.db.checkins), false);
});

test('最后一天是前天时视为已断签', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  store.db.checkins.push(...makeCheckins(user.id, 10, { endOffset: 2 }));
  assert.equal(domain.currentRun(store.db.checkins).length, 0);
});

test('完成十日后的第十一天被驳回，不影响已完成的十日', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  const checkins = makeCheckins(user.id, 11);
  checkins[10].status = 'rejected';
  store.db.checkins.push(...checkins);
  assert.equal(domain.formalEligible(store.db.checkins), true);
});

test('完成十日后再断签，已完成的十日仍然有效', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  store.db.checkins.push(...makeCheckins(user.id, 10, { endOffset: 3 }));
  assert.equal(domain.currentRun(store.db.checkins).length, 0);
  assert.equal(domain.formalEligible(store.db.checkins), true);
});

test('十幅通过后自动创建转正申请', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  store.db.checkins.push(...makeCheckins(user.id, 10));
  const application = domain.maybeCreateFormalApplication(store, user);
  assert.ok(application);
  assert.equal(application.type, 'formal');
  assert.equal(application.status, 'pending');
  assert.equal(store.db.applications.length, 1);
  assert.equal(domain.maybeCreateFormalApplication(store, user), null);
});

test('三十个不同天的作品才满足审核员条件', () => {
  const store = fakeStore();
  const user = makeUser({ role: 'member' });
  store.db.users.push(user);
  const today = dayKey();
  for (let index = 0; index < 30; index += 1) {
    const key = addDays(today, -index);
    store.db.posts.push({
      id: `p_${index}`,
      userId: user.id,
      status: 'approved',
      createdAt: `${key}T10:00:00.000Z`,
      category: 'oc',
    });
  }
  let eligibility = domain.moderatorEligibility(store, user);
  assert.equal(eligibility.distinctDays, 30);
  assert.equal(eligibility.eligible, true);

  // 同一天发 30 幅不算
  const store2 = fakeStore();
  const user2 = makeUser({ id: 'u_test2', role: 'member' });
  store2.db.users.push(user2);
  for (let index = 0; index < 30; index += 1) {
    store2.db.posts.push({
      id: `p2_${index}`,
      userId: user2.id,
      status: 'approved',
      createdAt: `${today}T10:00:00.000Z`,
      category: 'oc',
    });
  }
  eligibility = domain.moderatorEligibility(store2, user2);
  assert.equal(eligibility.distinctDays, 1);
  assert.equal(eligibility.eligible, false);
});

test('注册后按通过天数逐级解锁', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  let info = domain.onboarding(store, user);
  assert.equal(info.canView, false);
  assert.equal(info.canLike, false);
  assert.equal(info.canFull, false);

  store.db.checkins.push(...makeCheckins(user.id, 2));
  info = domain.onboarding(store, user);
  assert.equal(info.canView, true);
  assert.equal(info.canLike, false);

  const four = makeCheckins(user.id, 4);
  store.db.checkins = four;
  info = domain.onboarding(store, user);
  assert.equal(info.canLike, true);
  assert.equal(info.canFull, false);

  store.db.checkins = makeCheckins(user.id, 10);
  info = domain.onboarding(store, user);
  assert.equal(info.canFull, true);
});

test('审核员闲置 30 天自动降级，屿主不受影响', () => {
  const store = fakeStore();
  const inactive = makeUser({
    id: 'u_inactive',
    role: 'moderator',
    lastLoginAt: new Date(Date.now() - 31 * 86400000).toISOString(),
  });
  const active = makeUser({
    id: 'u_active',
    role: 'moderator',
    lastLoginAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  });
  const admin = makeUser({
    id: 'u_admin_test',
    role: 'admin',
    lastLoginAt: new Date(Date.now() - 300 * 86400000).toISOString(),
  });
  store.db.users.push(inactive, active, admin);
  const changed = domain.sweepInactiveModerators(store);
  assert.equal(changed, 1);
  assert.equal(inactive.role, 'member');
  assert.equal(active.role, 'moderator');
  assert.equal(admin.role, 'admin');
});

test('刚任命的审核员不会因旧登录时间立刻降级', () => {
  const store = fakeStore();
  const user = makeUser({
    role: 'moderator',
    lastLoginAt: new Date(Date.now() - 90 * 86400000).toISOString(),
    moderatorAt: new Date().toISOString(),
  });
  store.db.users.push(user);
  const changed = domain.sweepInactiveModerators(store);
  assert.equal(changed, 0);
  assert.equal(user.role, 'moderator');
});

test('通知与申请序列化包含十幅打卡', () => {
  const store = fakeStore();
  const user = makeUser();
  store.db.users.push(user);
  store.db.checkins.push(...makeCheckins(user.id, 10));
  const application = domain.maybeCreateFormalApplication(store, user);
  const serialized = domain.serializeApplication(store, application);
  assert.equal(serialized.checkins.length, 10);
  assert.equal(serialized.user.nickname, '测试');
  assert.equal(serialized.eligibility.currentCheckinsEligible, true);
});

console.log(`\n通过 ${passed} 项。\n`);
