'use strict';

const BASE = process.env.TEST_BASE || 'http://127.0.0.1:3101';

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

async function request(urlPath, { method = 'GET', body, cookie } = {}) {
  const init = { method, headers: { Accept: 'application/json' } };
  if (body !== undefined || method !== 'GET') {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body === undefined ? {} : body);
  }
  if (cookie) init.headers.Cookie = cookie;
  const response = await fetch(`${BASE}${urlPath}`, init);
  const data = await response.json();
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  return { status: response.status, data, cookie: cookies.map((item) => item.split(';')[0]).join('; ') };
}

async function register(username, nickname) {
  return request('/api/auth/register', {
    method: 'POST',
    body: { username, password: 'Test12345', nickname },
  });
}

async function main() {
  console.log(`\n绘屿审核员监督测试 @ ${BASE}\n`);
  const admin = await request('/api/auth/login', {
    method: 'POST',
    body: { username: 'yuzhu', password: 'Huiyu@2026' },
  });
  const c = await register('overseer_c', '监督测试丙');
  const d = await register('overseer_d', '监督测试丁');
  check('注册两个审核员候选', c.status === 200 && d.status === 200);
  await request(`/api/admin/users/${c.data.user.id}/role`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { role: 'moderator' },
  });
  await request(`/api/admin/users/${d.data.user.id}/role`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { role: 'moderator' },
  });
  const overview = await request('/api/reviewer-reviews', { cookie: c.cookie });
  check('审核员可以查看监督台', overview.status === 200 && overview.data.moderators.length >= 2);

  const open = await request('/api/reviewer-reviews', {
    method: 'POST',
    cookie: c.cookie,
    body: { targetId: d.data.user.id, reason: '测试：连续不处理审核队列，需要监督。' },
  });
  check('发起监督审核', open.status === 200 && open.data.case.status === 'voting');
  const caseId = open.data.case.id;

  const vote = await request(`/api/reviewer-reviews/${caseId}/vote`, {
    method: 'POST',
    cookie: c.cookie,
    body: { vote: 'approve' },
  });
  check(
    '达到 80% 后撤销审核员',
    vote.status === 200 && vote.data.revoked === true,
    JSON.stringify(vote.data),
  );
  const users = await request('/api/admin/users?q=监督测试丁', { cookie: admin.cookie });
  check('目标已降为岛民', users.data.users[0] && users.data.users[0].role === 'member');

  // 屿主直接撤销另一位审核员
  const direct = await request(`/api/admin/users/${c.data.user.id}/role`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { role: 'member' },
  });
  check('屿主可以直接撤销审核员', direct.status === 200);
  const users2 = await request('/api/admin/users?q=监督测试丙', { cookie: admin.cookie });
  check('被直接撤销后为岛民', users2.data.users[0] && users2.data.users[0].role === 'member');

  console.log(lines.join('\n'));
  console.log(`\n通过 ${passed} 项，失败 ${failed} 项。\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
