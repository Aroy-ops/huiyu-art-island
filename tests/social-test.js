'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.TEST_BASE || 'http://127.0.0.1:3101';
const IMAGE = `data:image/jpeg;base64,${fs.readFileSync(path.join(__dirname, '..', 'public', 'demo', 'art-2.jpg')).toString('base64')}`;

let passed = 0;
let failed = 0;
const lines = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    lines.push(`  ✓ ${name}`);
  } else {
    failed += 1;
    lines.push(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function request(urlPath, { method = 'GET', body, cookie, ip } = {}) {
  const init = { method, headers: { Accept: 'application/json' } };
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
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  return { status: response.status, data, cookie: cookies.map((item) => item.split(';')[0]).join('; ') };
}

async function login(username, password) {
  return request('/api/auth/login', { method: 'POST', body: { username, password } });
}

async function register(username, nickname) {
  return request('/api/auth/register', {
    method: 'POST',
    body: { username, password: 'Test12345', nickname },
  });
}

async function main() {
  console.log(`\n绘屿社交功能测试 @ ${BASE}\n`);
  const admin = await login('yuzhu', 'Huiyu@2026');
  check('屿主登录', admin.status === 200);
  const adminCookie = admin.cookie;

  const userA = await register('sociala', '社交测试甲');
  const userB = await register('socialb', '社交测试乙');
  check('注册两个测试账号', userA.status === 200 && userB.status === 200);
  await request(`/api/admin/users/${userA.data.user.id}/role`, {
    method: 'POST',
    cookie: adminCookie,
    body: { role: 'member' },
  });
  await request(`/api/admin/users/${userB.data.user.id}/role`, {
    method: 'POST',
    cookie: adminCookie,
    body: { role: 'member' },
  });

  // 标签
  const tag = await request('/api/tags', {
    method: 'POST',
    cookie: userA.cookie,
    body: { name: '社交测试标签', description: '测试标签说明' },
  });
  check('用户建立标签', tag.status === 200 && tag.data.tag.name === '社交测试标签', JSON.stringify(tag.data));
  const tagList = await request('/api/tags');
  check('标签目录包含新标签', tagList.data.tags.some((item) => item.name === '社交测试标签'));

  // 发布与审核
  const post = await request('/api/posts', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      title: '社交测试作品',
      category: 'oc',
      description: '用于收藏、评论与举报测试。',
      tags: ['社交测试标签'],
      image: IMAGE,
      policyAgreed: true,
    },
  });
  check('按要求确认规则后发布作品', post.status === 200);
  const postId = post.data.post.id;
  await request(`/api/review/posts/${postId}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'approve' },
  });

  // 收藏
  const favorite = await request(`/api/posts/${postId}/favorite`, { method: 'POST', cookie: userB.cookie });
  check('收藏作品', favorite.status === 200 && favorite.data.favorited === true && favorite.data.count === 1);
  const favorites = await request('/api/my/favorites', { cookie: userB.cookie });
  check('收藏列表包含作品', favorites.data.posts.some((item) => item.id === postId));
  const unfavorite = await request(`/api/posts/${postId}/favorite`, { method: 'POST', cookie: userB.cookie });
  check('取消收藏', unfavorite.status === 200 && unfavorite.data.favorited === false);

  // 评论
  const comment = await request(`/api/posts/${postId}/comments`, {
    method: 'POST',
    cookie: userB.cookie,
    body: { content: '这张画的光很好。' },
  });
  check('发表评论', comment.status === 200);
  const commentId = comment.data.comment.id;
  const guestComments = await request(`/api/posts/${postId}/comments`);
  check('未登录不能查看评论', guestComments.status === 401 && guestComments.data.code === 'login_required');
  const commentList = await request(`/api/posts/${postId}/comments`, { cookie: userB.cookie });
  check('登录后可以查看评论', commentList.status === 200 && commentList.data.comments.length === 1);

  const likePost = await request(`/api/posts/${postId}/like`, { method: 'POST', cookie: userB.cookie });
  check('点赞作品', likePost.status === 200 && likePost.data.liked === true && likePost.data.count === 1);
  const likeComment = await request(`/api/comments/${commentId}/like`, { method: 'POST', cookie: userA.cookie });
  check('点赞评论', likeComment.status === 200 && likeComment.data.liked === true);
  const reply = await request(`/api/posts/${postId}/comments`, {
    method: 'POST',
    cookie: userA.cookie,
    body: { content: '谢谢，光是从窗边来的。', parentId: commentId },
  });
  check('回复评论', reply.status === 200 && reply.data.comment.parentId === commentId);
  const threaded = await request(`/api/posts/${postId}/comments?sort=hot`, { cookie: userB.cookie });
  check(
    '评论区按热度聚合回复',
    threaded.status === 200 &&
      threaded.data.comments[0].replies.length === 1 &&
      threaded.data.comments[0].likeCount === 1,
    JSON.stringify(threaded.data),
  );

  // 举报评论并处理
  const reportComment = await request('/api/reports', {
    method: 'POST',
    cookie: userA.cookie,
    body: { targetType: 'comment', targetId: commentId, reason: 'harassment', detail: '测试举报' },
  });
  check('举报评论', reportComment.status === 200);
  const queue = await request('/api/review/queue?type=reports', { cookie: adminCookie });
  const reportItem = queue.data.items.find((item) => item.targetType === undefined) || queue.data.items[0];
  check('审核台出现举报', queue.status === 200 && queue.data.items.length > 0);
  const reportId = queue.data.items[0].id;
  const resolveComment = await request(`/api/review/reports/${reportId}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'resolve', note: '测试处理：隐藏评论。' },
  });
  check('举报成立并处理评论', resolveComment.status === 200);
  const commentAfter = await request(`/api/posts/${postId}/comments`, { cookie: userB.cookie });
  check('被处理评论不再公开', commentAfter.data.comments.length === 0);

  // 头像
  const avatar = await request('/api/auth/avatar', {
    method: 'POST',
    cookie: userA.cookie,
    body: { image: IMAGE },
  });
  check('上传头像', avatar.status === 200 && Boolean(avatar.data.user.avatar));
  const profile = await request(`/api/users/${userA.data.user.id}`, { cookie: userB.cookie });
  check('头像显示在创作者页', Boolean(profile.data.user.avatar));

  // 活动
  const event = await request('/api/events', {
    method: 'POST',
    cookie: userA.cookie,
    body: {
      title: '社交测试活动',
      description: '这是一个用于测试的活动申请，至少十个字符。',
      startDate: '2027-02-01',
      endDate: '2027-02-28',
      cover: IMAGE,
    },
  });
  check('申请活动', event.status === 200 && event.data.event.status === 'pending');
  const eventApprove = await request(`/api/review/events/${event.data.event.id}`, {
    method: 'POST',
    cookie: adminCookie,
    body: { decision: 'approve' },
  });
  check('屿主通过活动', eventApprove.status === 200);
  const eventList = await request('/api/events', { cookie: userB.cookie });
  check('活动出现在公开页', eventList.data.events.some((item) => item.title === '社交测试活动'));

  // 私信
  const message = await request('/api/messages', {
    method: 'POST',
    cookie: userB.cookie,
    body: { toUserId: userA.data.user.id, content: '你好，想和你聊聊这幅画。' },
  });
  check('发送私信', message.status === 200);
  const threads = await request('/api/messages/threads', { cookie: userA.cookie });
  check('收件箱有会话', threads.data.threads.length === 1);
  const conversation = await request(`/api/messages/${userB.data.user.id}`, { cookie: userA.cookie });
  check('读取会话', conversation.status === 200 && conversation.data.messages.length === 1);

  // 关闭私信
  await request('/api/auth/preferences', {
    method: 'PATCH',
    cookie: userA.cookie,
    body: { allowMessages: false },
  });
  const blockedByPreference = await request('/api/messages', {
    method: 'POST',
    cookie: userB.cookie,
    body: { toUserId: userA.data.user.id, content: '这条应该被拦截。' },
  });
  check('关闭私信后无法发送', blockedByPreference.status === 403);
  await request('/api/auth/preferences', {
    method: 'PATCH',
    cookie: userA.cookie,
    body: { allowMessages: true },
  });

  // 拉黑
  const block = await request(`/api/blocks/${userA.data.user.id}`, { method: 'POST', cookie: userB.cookie });
  check('拉黑用户', block.status === 200 && block.data.blocked === true);
  const messageBlocked = await request('/api/messages', {
    method: 'POST',
    cookie: userB.cookie,
    body: { toUserId: userA.data.user.id, content: '拉黑后不该发送成功。' },
  });
  check('拉黑后私信被拦截', messageBlocked.status === 403);
  const commentBlocked = await request(`/api/posts/${postId}/comments`, {
    method: 'POST',
    cookie: userB.cookie,
    body: { content: '拉黑后不该评论成功。' },
  });
  check('拉黑后评论被拦截', commentBlocked.status === 403);

  // 举报作品并处理
  const reportPost = await request('/api/reports', {
    method: 'POST',
    cookie: userB.cookie,
    body: { targetType: 'post', targetId: postId, reason: 'ai', detail: '疑似 AI 融图' },
  });
  check('举报作品', reportPost.status === 200);
  const queue2 = await request('/api/review/queue?type=reports', { cookie: adminCookie });
  const postReport = queue2.data.items.find((item) => item.target && item.target.type === 'post');
  check('举报队列包含作品', Boolean(postReport));
  if (postReport) {
    const resolvePost = await request(`/api/review/reports/${postReport.id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { decision: 'resolve', note: '测试处理：移除作品。' },
    });
    check('举报成立并移除作品', resolvePost.status === 200);
    const hiddenPost = await request(`/api/posts/${postId}`, { cookie: userB.cookie });
    check('被移除作品不再公开', hiddenPost.status === 404);
  }

  // 用户举报与封号
  const reportUser = await request('/api/reports', {
    method: 'POST',
    cookie: userB.cookie,
    body: { targetType: 'user', targetId: userA.data.user.id, reason: 'other', detail: '测试用户举报' },
  });
  check('举报用户', reportUser.status === 200);
  const queue3 = await request('/api/review/queue?type=reports', { cookie: adminCookie });
  const userReport = queue3.data.items.find((item) => item.target && item.target.type === 'user');
  if (userReport) {
    const resolveUser = await request(`/api/review/reports/${userReport.id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { decision: 'resolve', note: '测试处理：封禁账号。' },
    });
    check('屿主处理用户举报并封号', resolveUser.status === 200);
    const loginBanned = await login('sociala', 'Test12345');
    check('被举报封禁后无法登录', loginBanned.status === 403);
    await request(`/api/admin/users/${userA.data.user.id}/unban`, { method: 'POST', cookie: adminCookie });
  }

  console.log(lines.join('\n'));
  console.log(`\n通过 ${passed} 项，失败 ${failed} 项。\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
