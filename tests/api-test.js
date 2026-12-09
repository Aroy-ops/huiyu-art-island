'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.TEST_BASE || 'http://127.0.0.1:3100';
const IMAGE = `data:image/jpeg;base64,${fs.readFileSync(path.join(__dirname, '..', 'public', 'demo', 'art-1.jpg')).toString('base64')}`;

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    results.push(`  ✓ ${name}`);
  } else {
    failed += 1;
    results.push(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function request(urlPath, { method = 'GET', body, cookie, ip, headers = {} } = {}) {
  const init = { method, headers: { Accept: 'application/json', ...headers } };
  if (body !== undefined || method !== 'GET') {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body === undefined ? {} : body);
  }
  if (cookie) init.headers.Cookie = cookie;
  if (ip) init.headers['X-Forwarded-For'] = ip;
  const response = await fetch(`${BASE}${urlPath}`, init);
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  const rawCookie = setCookies.map((item) => item.split(';')[0]).join('; ');
  return { status: response.status, data, cookie: rawCookie };
}

function cookieOf(result) {
  return result.cookie || '';
}

async function main() {
  console.log(`\n绘屿 API 测试 @ ${BASE}\n`);

  const health = await request('/api/health');
  check('健康检查', health.status === 200 && health.data.ok, JSON.stringify(health.data));

  const guestGallery = await request('/api/gallery?pageSize=3');
  check('未登录不能查看画廊', guestGallery.status === 401 && guestGallery.data.code === 'login_required');

  const badLogin = await request('/api/auth/login', { method: 'POST', body: { username: 'yuzhu', password: 'wrong' } });
  check('错误密码被拒绝', badLogin.status === 401);

  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { username: 'yuzhu', password: 'Huiyu@2026' },
  });
  check('屿主登录', adminLogin.status === 200 && adminLogin.data.user.role === 'admin', JSON.stringify(adminLogin.data));
  const adminCookie = cookieOf(adminLogin);

  const me = await request('/api/auth/me', { cookie: adminCookie });
  check('获取当前账号', me.status === 200 && me.data.user.id === 'u_admin');

  const gallery = await request('/api/gallery?pageSize=3', { cookie: adminCookie });
  check('登录后可以查看画廊', gallery.status === 200 && gallery.data.items.length === 3, `status=${gallery.status}`);
  check('画廊分类正确', gallery.data.items.every((item) => ['fanart', 'oc', 'art'].includes(item.category)));

  const username = 'testislander';
  const register = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password: 'Test12345', nickname: '测试岛民' },
  });
  const userCookie = cookieOf(register);
  check('用户名注册并自动登录', register.status === 200 && register.data.user.role === 'pending', JSON.stringify(register.data));
  check('注册后获得十日进度', register.data.summary && register.data.summary.daysRequired === 10);
  check('用户名唯一性校验', register.data.user.username === username);
  const duplicateUsername = await request('/api/auth/register', {
    method: 'POST',
    body: { username, password: 'Test12345', nickname: '重复用户名' },
  });
  check('重复用户名被拒绝', duplicateUsername.status === 409);

  const userMe = await request('/api/auth/me', { cookie: userCookie });
  check('预备岛民身份', userMe.data.user.role === 'pending');

  const forbiddenPost = await request('/api/posts', {
    method: 'POST',
    cookie: userCookie,
    body: { title: '还没转正', category: 'oc', image: IMAGE },
  });
  check('预备岛民不能发布作品', forbiddenPost.status === 403);

  const checkin = await request('/api/checkins', {
    method: 'POST',
    cookie: userCookie,
    body: { image: IMAGE, note: '第一天的练习' },
  });
  check('提交第一天打卡', checkin.status === 200 && checkin.data.summary.streak === 1, JSON.stringify(checkin.data));
  const checkinId = checkin.data.checkin.id;

  const duplicate = await request('/api/checkins', {
    method: 'POST',
    cookie: userCookie,
    body: { image: IMAGE, note: '重复提交' },
  });
  check('同一天不能重复打卡', duplicate.status === 409);

  const queue = await request('/api/review/queue', { cookie: adminCookie });
  check('审核台出现待审打卡', queue.status === 200 && queue.data.checkins.length === 1);

  const approve = await request(`/api/review/checkins/${checkinId}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'approve', note: '线条很松，继续。' },
  });
  check('通过打卡', approve.status === 200);

  const userAfter = await request('/api/auth/me', { cookie: userCookie });
  check('打卡通过后进度更新', userAfter.data.summary.approvedInRun === 1);
  check('通过 1 天仍不能查看作品', userAfter.data.onboarding.canView === false);
  const lockedGallery = await request('/api/gallery', { cookie: userCookie });
  check('服务端拦截未解锁画廊', lockedGallery.status === 403 && lockedGallery.data.code === 'onboarding_view');

  const promote = await request(`/api/admin/users/${userMe.data.user.id}/role`, {
    method: 'POST',
    cookie: adminCookie,
    body: { role: 'member' },
  });
  check('屿主手动调整身份', promote.status === 200);
  const userCookie2 = userCookie;

  const post = await request('/api/posts', {
    method: 'POST',
    cookie: userCookie2,
    body: {
      title: '测试作品：海风',
      category: 'oc',
      description: '用于接口测试的作品。',
      tags: ['测试', '海风'],
      image: IMAGE,
      policyAgreed: true,
    },
  });
  check('正式岛民发布作品', post.status === 200 && post.data.post.status === 'pending', JSON.stringify(post.data));
  const postId = post.data.post.id;

  const publicBefore = await request(`/api/posts/${postId}`);
  check('未登录看不到待审作品', publicBefore.status === 401);

  const approvePost = await request(`/api/review/posts/${postId}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'approve' },
  });
  check('作品审核通过', approvePost.status === 200);

  const publicAfter = await request(`/api/posts/${postId}`, { cookie: userCookie2 });
  check('通过后作品对登录用户公开', publicAfter.status === 200 && publicAfter.data.post.status === 'approved');

  const search = await request('/api/gallery?q=' + encodeURIComponent('海风'), { cookie: adminCookie });
  check('搜索到新作品', search.status === 200 && search.data.total === 1, JSON.stringify(search.data));

  const category = await request('/api/gallery?category=oc', { cookie: adminCookie });
  check('按分类筛选', category.status === 200 && category.data.items.every((item) => item.category === 'oc'));

  const settings = await request('/api/admin/settings', { cookie: adminCookie });
  check('读取安全设置', settings.status === 200 && settings.data.settings.ipDistinctLimit === 3);
  check('IP 自动封禁默认关闭', settings.data.settings.ipAutoBan === false);

  const patchSettings = await request('/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { ipDistinctLimit: 4 },
  });
  check('修改安全设置', patchSettings.status === 200 && patchSettings.data.settings.ipDistinctLimit === 4);
  await request('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { ipDistinctLimit: 3 } });
  const patchAutoBan = await request('/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { ipAutoBan: false },
  });
  check('可以关闭 IP 自动封禁', patchAutoBan.status === 200 && patchAutoBan.data.settings.ipAutoBan === false);
  await request('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { ipAutoBan: true } });

  const adminUsers = await request('/api/admin/users?q=测试', { cookie: adminCookie });
  check('后台搜索用户', adminUsers.status === 200 && adminUsers.data.users.some((user) => user.nickname === '测试岛民'));

  const audit = await request('/api/admin/audit', { cookie: adminCookie });
  check('操作日志有记录', audit.status === 200 && audit.data.entries.length > 0);

  const notifications = await request('/api/notifications', { cookie: userCookie2 });
  check('用户收到通知', notifications.status === 200 && notifications.data.notifications.length > 0);

  // 账号不可变，昵称可改且全站唯一
  const nameUser = await request('/api/auth/register', {
    method: 'POST',
    body: { username: 'nameuser', nickname: '昵称甲', password: 'Test12345' },
  });
  const nameCookie = cookieOf(nameUser);
  const rename = await request('/api/auth/profile', {
    method: 'PATCH',
    cookie: nameCookie,
    body: { nickname: 'Aroy', bio: '改名测试' },
  });
  check('昵称可以修改', rename.status === 200 && rename.data.user.nickname === 'Aroy');
  check('改名不影响登录账号', rename.data.user.username === 'nameuser');
  const loginAfterRename = await request('/api/auth/login', {
    method: 'POST',
    body: { username: 'nameuser', password: 'Test12345' },
  });
  check('改名后仍用原账号登录', loginAfterRename.status === 200 && loginAfterRename.data.user.nickname === 'Aroy');
  const duplicateNickname = await request('/api/auth/register', {
    method: 'POST',
    body: { username: 'nameuser2', nickname: 'Aroy', password: 'Test12345' },
  });
  check('昵称不能重复', duplicateNickname.status === 409);
  const nicknameAsAccount = await request('/api/auth/register', {
    method: 'POST',
    body: { username: 'Aroy', nickname: '另一个名字', password: 'Test12345' },
  });
  check('账号不能占用他人昵称', nicknameAsAccount.status === 409);

  // 同省换 IP（运营商、商场 Wi-Fi）不应封号。
  const localReg = await request('/api/auth/register', {
    method: 'POST',
    body: { username: 'iplocal', password: 'Test12345', nickname: '同省换网测试' },
    ip: '198.51.100.10',
  });
  const localCookie = cookieOf(localReg);
  await request('/api/auth/me', { cookie: localCookie, ip: '198.51.100.11' });
  const localThird = await request('/api/auth/me', { cookie: localCookie, ip: '198.51.100.12' });
  check('同省快速换 IP 不封号', localThird.status === 200, JSON.stringify(localThird.data));

  // 跨省不可能移动才封号。
  const ipUsername = 'iptest';
  const ipReg = await request('/api/auth/register', {
    method: 'POST',
    body: { username: ipUsername, password: 'Test12345', nickname: 'IP测试' },
    ip: '203.0.113.10',
  });
  const ipCookie = cookieOf(ipReg);
  await request('/api/auth/me', { cookie: ipCookie, ip: '203.0.113.11' });
  const third = await request('/api/auth/me', { cookie: ipCookie, ip: '203.0.113.12' });
  check('跨省快速变动自动封禁', third.status === 403, JSON.stringify(third.data));
  const bannedLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { username: ipUsername, password: 'Test12345' },
    ip: '203.0.113.12',
  });
  check('封禁后不能登录', bannedLogin.status === 403);

  const ipUser = await request('/api/admin/users?q=IP测试', { cookie: adminCookie });
  const bannedUser = ipUser.data.users[0];
  const unban = await request(`/api/admin/users/${bannedUser.id}/unban`, { method: 'POST', cookie: adminCookie });
  check('屿主可以解封', unban.status === 200);

  // 驳回与当天重新提交
  const rejectReg = await request('/api/auth/register', {
    method: 'POST',
    body: { username: 'resubmituser', password: 'Test12345', nickname: '重交测试' },
  });
  const rejectCookie = cookieOf(rejectReg);
  const firstSubmit = await request('/api/checkins', {
    method: 'POST',
    cookie: rejectCookie,
    body: { image: IMAGE, note: '先交这一版' },
  });
  await request(`/api/review/checkins/${firstSubmit.data.checkin.id}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'reject', note: '画面太暗，重新拍一张。' },
  });
  const rejectedMe = await request('/api/auth/me', { cookie: rejectCookie });
  check(
    '驳回后当天可以重新提交',
    rejectedMe.data.summary.todayStatus === 'rejected' && rejectedMe.data.summary.canCheckin === true,
    JSON.stringify(rejectedMe.data.summary),
  );
  const resubmit = await request('/api/checkins', {
    method: 'POST',
    cookie: rejectCookie,
    body: { image: IMAGE, note: '重新拍了一张，光线好一些。' },
  });
  check('当天重新提交成功且不增加天数', resubmit.status === 200 && resubmit.data.summary.streak === 1);
  const rejectQueue = await request('/api/review/queue?type=checkins', { cookie: adminCookie });
  check('重新提交回到审核队列', rejectQueue.data.items.some((item) => item.user.nickname === '重交测试'));
  await request(`/api/review/checkins/${resubmit.data.checkin.id}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'approve' },
  });
  const finalMe = await request('/api/auth/me', { cookie: rejectCookie });
  check('重新提交后审核通过', finalMe.data.summary.approvedInRun === 1);

  // 板绘必须附过程图
  const digitalReg = await request('/api/auth/register', {
    method: 'POST',
    body: { username: 'digitaluser', nickname: '板绘测试', password: 'Test12345' },
  });
  const digitalCookie = cookieOf(digitalReg);
  const noProcess = await request('/api/checkins', {
    method: 'POST',
    cookie: digitalCookie,
    body: { image: IMAGE, medium: 'digital', note: '只有成图' },
  });
  check('板绘缺少过程图被拒绝', noProcess.status === 400);
  const withProcess = await request('/api/checkins', {
    method: 'POST',
    cookie: digitalCookie,
    body: { image: IMAGE, processImage: IMAGE, medium: 'digital', note: '附上软件截图' },
  });
  check('板绘附过程图后可以提交', withProcess.status === 200 && withProcess.data.checkin.medium === 'digital');

  const hideWorks = await request('/api/auth/preferences', {
    method: 'PATCH',
    cookie: userCookie2,
    body: { hideWorks: true },
  });
  check('可以隐藏自己的作品', hideWorks.status === 200 && hideWorks.data.user.hideWorks === true);
  const hiddenGallery = await request('/api/gallery?pageSize=48', { cookie: adminCookie });
  check('隐藏作品不出现在画廊', hiddenGallery.status === 200 && !hiddenGallery.data.items.some((item) => item.id === postId));
  const showWorks = await request('/api/auth/preferences', {
    method: 'PATCH',
    cookie: userCookie2,
    body: { hideWorks: false },
  });
  check('可以重新公开作品', showWorks.status === 200 && showWorks.data.user.hideWorks === false);

  const adminPosts = await request('/api/admin/posts?pageSize=50', { cookie: adminCookie });
  check('后台可以看到作品列表', adminPosts.status === 200 && adminPosts.data.posts.some((item) => item.id === postId));
  const deleteOtherPost = await request(`/api/posts/${postId}`, { method: 'DELETE', cookie: adminCookie });
  check('屿主可以删除别人的作品', deleteOtherPost.status === 200);
  const deletedPost = await request(`/api/posts/${postId}`);
  check('删除后的作品不再公开', deletedPost.status === 404);

  const logout = await request('/api/auth/logout', { method: 'POST', cookie: userCookie2 });
  check('退出登录', logout.status === 200);
  const afterLogout = await request('/api/auth/me', { cookie: userCookie2 });
  check('退出后会话失效', afterLogout.status === 401);

  console.log(results.join('\n'));
  console.log(`\n通过 ${passed} 项，失败 ${failed} 项。\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
