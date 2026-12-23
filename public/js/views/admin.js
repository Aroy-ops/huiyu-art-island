import { api } from '../api.js';
import { state, navigate, refreshMe, hasRole } from '../store.js';
import { applyAppearance } from '../appearance.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  roleBadge,
  roleBadges,
  roleLabel,
  statusChip,
  formatDate,
  relativeTime,
  loadingBlock,
  emptyBlock,
  toast,
  promptDialog,
  confirmDialog,
  openModal,
  setBusy,
  fileToDataUrl,
} from '../ui.js';

const TABS = [
  { key: 'users', label: '岛民管理' },
  { key: 'bans', label: '封号管理' },
  { key: 'appointments', label: '审核员任命' },
  { key: 'posts', label: '作品管理' },
  { key: 'settings', label: '安全设置' },
  { key: 'characters', label: '角色台词' },
  { key: 'npcs', label: 'NPC管理' },
  { key: 'appearance', label: '外观设置' },
  { key: 'announcement', label: '公告' },
  { key: 'audit', label: '操作日志' },
];

function userRow(user) {
  const actor = state.me && state.me.role;
  const isOwner = actor === 'admin';
  const isChancellor = actor === 'chancellor';
  const isLord = actor === 'lord';
  const actions = [];
  const targetProtected =
    user.role === 'admin' ||
    (user.isNpc && !isOwner) ||
    (isChancellor && user.role === 'chancellor') ||
    (isLord && ['lord', 'chancellor'].includes(user.role));
  if (!targetProtected) {
    const isModeratorPosition = hasRole(user, 'moderator');
    const isTeacherPosition = hasRole(user, 'teacher');
    if (isModeratorPosition) {
      actions.push(`<button class="link-btn" type="button" data-position-toggle="moderator" data-enabled="false" data-id="${user.id}">撤销审核员</button>`);
    } else if (user.status === 'active') {
      actions.push(`<button class="link-btn" type="button" data-position-toggle="moderator" data-enabled="true" data-id="${user.id}">${isLord ? '提名审核员' : '任命审核员'}</button>`);
    }
    if (isOwner) {
      if (isTeacherPosition) {
        actions.push(`<button class="link-btn" type="button" data-position-toggle="teacher" data-enabled="false" data-id="${user.id}">撤销教师</button>`);
      } else if (user.status === 'active') {
        actions.push(`<button class="link-btn" type="button" data-position-toggle="teacher" data-enabled="true" data-id="${user.id}">任命教师</button>`);
      }
    }
    if (isOwner || isChancellor) {
      actions.push(`<select class="select role-select" data-role-select="${user.id}" aria-label="调整地位">
        <option value="">调整地位…</option>
        <option value="member" ${user.role === 'member' ? 'selected' : ''}>岛民</option>
        <option value="lord" ${user.role === 'lord' ? 'selected' : ''}>封臣</option>
        ${isOwner ? `<option value="chancellor" ${user.role === 'chancellor' ? 'selected' : ''}>宰相</option>` : ''}
      </select>`);
    }
    if (user.status === 'banned') {
      const ownerOrChancellorBan = ['admin', 'chancellor'].includes(user.banInfo && user.banInfo.byRole);
      if (!(isLord && ownerOrChancellorBan)) {
        actions.push(`<button class="link-btn" type="button" data-action="unban" data-id="${user.id}">解封</button>`);
      } else {
        actions.push('<span class="faint" style="font-size:10px">无权解封</span>');
      }
    } else {
      actions.push(`<button class="link-btn link-btn--danger" type="button" data-action="ban" data-id="${user.id}">封禁</button>`);
    }
    if (isOwner) {
      actions.push(`<button class="link-btn" type="button" data-action="restart-ritual" data-id="${user.id}">重淬</button>`);
    }
    if (isOwner && !user.pardoned) {
      actions.push(`<button class="link-btn" type="button" data-action="pardon" data-id="${user.id}">赦免七日打卡</button>`);
    }
    if (isOwner) {
      actions.push(`<button class="link-btn" type="button" data-action="reset" data-id="${user.id}">重置密码</button>`);
      actions.push(`<button class="link-btn link-btn--danger" type="button" data-action="expel" data-id="${user.id}">驱逐</button>`);
    }
  }
  return `
    <tr>
      <td>
        <div class="user-cell">
          ${avatarHtml(user, 'avatar--sm')}
          <div><strong>${escapeHtml(user.nickname)}</strong><small>@${escapeHtml(user.username || '')}</small></div>
        </div>
      </td>
      <td>${roleBadges(user)}${user.pardoned ? '<div class="faint" style="font-size:9.5px;margin-top:2px">已赦免七日打卡</div>' : ''}${user.moderatorDemotedReason ? `<div class="faint" style="font-size:9.5px;margin-top:2px">闲置降级</div>` : ''}</td>
      <td>${user.status === 'banned' ? '<span class="status-chip status-chip--rejected">已封禁</span>' : '<span class="status-chip status-chip--approved">正常</span>'}</td>
      <td><span style="font-family:var(--font-latin)">${user.counts.approvedPosts}</span><span class="faint"> / ${user.counts.posts}</span></td>
      <td><span class="faint" style="font-size:10.5px">${escapeHtml(user.lastLoginLabel)}</span></td>
      <td><div class="cell-actions">${actions.join('') || '<span class="faint">—</span>'}</div></td>
    </tr>`;
}

function usersPage(data, query) {
  const q = query.get('q') || '';
  const role = query.get('role') || '';
  const status = query.get('status') || '';
  return `
    <div class="admin-stats">
      <div class="admin-stat"><b>${data.stats.total}</b><span>全部账号</span></div>
      <div class="admin-stat"><b>${data.stats.pending}</b><span>预备岛民</span></div>
      <div class="admin-stat"><b>${data.stats.members}</b><span>正式岛民</span></div>
      <div class="admin-stat"><b>${data.stats.moderators}</b><span>审核员</span></div>
      <div class="admin-stat"><b>${data.stats.teachers || 0}</b><span>教师</span></div>
      <div class="admin-stat"><b>${data.stats.lords || 0}</b><span>封臣</span></div>
      <div class="admin-stat"><b>${data.stats.chancellors || 0}</b><span>宰相</span></div>
      <div class="admin-stat"><b>${data.stats.banned}</b><span>封禁中</span></div>
      <div class="admin-stat"><b>${data.stats.works}</b><span>作品总数</span></div>
    </div>
    <form class="admin-toolbar" data-user-filter>
      <input class="input" type="search" name="q" placeholder="搜索昵称或登录账号" value="${escapeHtml(q)}">
      <select class="select" name="role">
        <option value="">全部身份</option>
        <option value="pending" ${role === 'pending' ? 'selected' : ''}>预备岛民</option>
        <option value="member" ${role === 'member' ? 'selected' : ''}>岛民</option>
        <option value="moderator" ${role === 'moderator' ? 'selected' : ''}>审核员</option>
        <option value="teacher" ${role === 'teacher' ? 'selected' : ''}>教师</option>
        <option value="lord" ${role === 'lord' ? 'selected' : ''}>封臣</option>
        <option value="chancellor" ${role === 'chancellor' ? 'selected' : ''}>宰相</option>
        <option value="admin" ${role === 'admin' ? 'selected' : ''}>屿主</option>
      </select>
      <select class="select" name="status">
        <option value="">全部状态</option>
        <option value="active" ${status === 'active' ? 'selected' : ''}>正常</option>
        <option value="banned" ${status === 'banned' ? 'selected' : ''}>封禁</option>
      </select>
      <button class="btn btn--ghost btn--small" type="submit">筛选</button>
      ${q || role || status ? `<a class="link-btn" href="#/admin">清除</a>` : ''}
      <span class="faint" style="font-size:11px;margin-left:auto">共 ${data.total} 个账号</span>
    </form>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>岛民</th><th>身份</th><th>状态</th><th>作品</th><th>最后登录</th><th>操作</th></tr></thead>
        <tbody>${data.users.map((user) => userRow(user)).join('') || '<tr><td colspan="6"><div class="review-empty"><h3>没有符合条件的账号</h3></div></td></tr>'}</tbody>
      </table>
    </div>
    ${
      data.pages > 1
        ? `<div class="pagination">${Array.from({ length: data.pages }, (_, index) => {
            const page = index + 1;
            const params = new URLSearchParams({ tab: 'users' });
            if (q) params.set('q', q);
            if (role) params.set('role', role);
            if (status) params.set('status', status);
            if (page > 1) params.set('page', String(page));
            return `<a class="page-btn ${page === data.page ? 'is-active' : ''}" href="#/admin?${params.toString()}">${page}</a>`;
          }).join('')}</div>`
        : ''
    }`;
}

function postsPage(data, query) {
  const q = query.get('q') || '';
  const status = query.get('status') || '';
  return `
    <div class="admin-stats">
      <div class="admin-stat"><b>${data.stats.total}</b><span>全部作品</span></div>
      <div class="admin-stat"><b>${data.stats.approved}</b><span>已公开</span></div>
      <div class="admin-stat"><b>${data.stats.pending}</b><span>待审核</span></div>
      <div class="admin-stat"><b>${data.stats.rejected}</b><span>已驳回</span></div>
    </div>
    <form class="admin-toolbar" data-post-filter>
      <input class="input" type="search" name="q" placeholder="搜索作品名、说明、标签或作者" value="${escapeHtml(q)}">
      <select class="select" name="status">
        <option value="">全部状态</option>
        <option value="approved" ${status === 'approved' ? 'selected' : ''}>已公开</option>
        <option value="pending" ${status === 'pending' ? 'selected' : ''}>待审核</option>
        <option value="rejected" ${status === 'rejected' ? 'selected' : ''}>已驳回</option>
      </select>
      <button class="btn btn--ghost btn--small" type="submit">筛选</button>
      ${q || status ? `<a class="link-btn" href="#/admin?tab=posts">清除</a>` : ''}
      <span class="faint" style="font-size:11px;margin-left:auto">共 ${data.total} 幅</span>
    </form>
    <div class="table-wrap">
      <table class="data admin-post-table">
        <thead><tr><th>作品</th><th>作者</th><th>状态</th><th>提交时间</th><th>操作</th></tr></thead>
        <tbody>
          ${
            data.posts.length
              ? data.posts
                  .map(
                    (post) => `
                      <tr>
                        <td>
                          <a class="admin-work-cell" href="#/work/${escapeHtml(post.id)}">
                            <img src="${escapeHtml(post.image)}" alt="" loading="lazy">
                            <strong>${escapeHtml(post.title)}</strong>
                          </a>
                        </td>
                        <td><span>${escapeHtml(post.author.nickname)}</span><br><small class="faint">@${escapeHtml(post.author.username || '')}</small></td>
                        <td>${statusChip(post.status)}</td>
                        <td><span class="faint" style="font-size:10.5px">${formatDate(post.createdAt, true)}</span></td>
                        <td>
                          <div class="cell-actions">
                            <a class="link-btn" href="#/work/${escapeHtml(post.id)}">查看</a>
                            <button class="link-btn link-btn--danger" type="button" data-delete-admin-post="${escapeHtml(post.id)}" data-title="${escapeHtml(post.title)}">删除</button>
                          </div>
                        </td>
                      </tr>`,
                  )
                  .join('')
              : '<tr><td colspan="6"><div class="review-empty"><h3>没有符合条件的作品</h3></div></td></tr>'
          }
        </tbody>
      </table>
    </div>
    ${
      data.pages > 1
        ? `<div class="pagination">${Array.from({ length: data.pages }, (_, index) => {
            const page = index + 1;
            const params = new URLSearchParams({ tab: 'posts' });
            if (q) params.set('q', q);
            if (status) params.set('status', status);
            if (page > 1) params.set('page', String(page));
            return `<a class="page-btn ${page === data.page ? 'is-active' : ''}" href="#/admin?${params.toString()}">${page}</a>`;
          }).join('')}</div>`
        : ''
    }`;
}

function settingsPage(settings) {
  return `
    <form class="settings-form" data-settings-form>
      <div class="setting-row" style="grid-column:1/-1">
        <label>IP 自动封禁开关</label>
        <div class="switch-row">
          <div><strong>启用 IP 自动封禁</strong><span>默认关闭。开启后也只有跨省/跨国、距离超过 300 公里且速度不可能达到时才会封；关闭时只记录最近 IP，由屿主手动处理。</span></div>
          <label class="switch"><input type="checkbox" name="ipAutoBan" ${settings.ipAutoBan === true ? 'checked' : ''}><i></i></label>
        </div>
      </div>
      <div class="setting-row">
        <label for="set-window">IP 变动统计窗口（分钟）</label>
        <input class="input" id="set-window" name="ipWindowMinutes" type="number" min="1" max="60" value="${settings.ipWindowMinutes}">
        <p>在这个时间窗口内出现多个不同 IP，才可能触发自动封禁。</p>
      </div>
      <div class="setting-row">
        <label for="set-limit">不同 IP 数量阈值</label>
        <input class="input" id="set-limit" name="ipDistinctLimit" type="number" min="2" max="10" value="${settings.ipDistinctLimit}">
        <p>达到这个数量立即封禁。默认 3 个不同 IP。NAT / 移动网络可能误伤，请谨慎调整。</p>
      </div>
      <div class="setting-row">
        <label for="set-inactive">审核员闲置天数</label>
        <input class="input" id="set-inactive" name="moderatorInactiveDays" type="number" min="1" max="365" value="${settings.moderatorInactiveDays}">
        <p>超过这个天数没有登录，审核员资格自动失效，降为正式岛民。</p>
      </div>
      <div class="setting-row" style="grid-column:1/-1">
        <label>未开始打卡的预备岛民清理</label>
        <div class="switch-row">
          <div><strong>自动清理从未开始打卡的预备岛民</strong><span>默认关闭。开启后，注册超过设定天数、从未提交过任何打卡的活跃预备岛民，会自动清除账号和用户数据。只要提交过任意一次打卡（待审核、已通过或被驳回）就永远不会被清理；被封禁账号不会自动清理。</span></div>
          <label class="switch"><input type="checkbox" name="autoPurgeUnstartedPending" ${settings.autoPurgeUnstartedPending === true ? 'checked' : ''}><i></i></label>
        </div>
      </div>
      <div class="setting-row">
        <label for="set-unstarted-pending">未开始打卡清理天数</label>
        <input class="input" id="set-unstarted-pending" name="unstartedPendingDays" type="number" min="1" max="365" value="${settings.unstartedPendingDays || 30}">
        <p>从注册时间开始计算，默认 30 天。只清理从未提交过打卡的活跃预备岛民。</p>
      </div>
      <div class="setting-row" style="grid-column:1/-1">
        <label>安全策略</label>
        <div>
          <div class="switch-row">
            <div><strong>屿主账号豁免 IP 自动封禁</strong><span>避免管理员自己换网络时把自己锁在门外。</span></div>
            <label class="switch"><input type="checkbox" name="exemptAdminFromIpBan" ${settings.exemptAdminFromIpBan !== false ? 'checked' : ''}><i></i></label>
          </div>
          <div class="switch-row">
            <div><strong>审核员可以审核打卡</strong><span>关闭后，七日打卡只能由屿主亲自审核。</span></div>
            <label class="switch"><input type="checkbox" name="reviewersCanReviewCheckins" ${settings.reviewersCanReviewCheckins !== false ? 'checked' : ''}><i></i></label>
          </div>
          <div class="switch-row">
            <div><strong>开放新注册</strong><span>关闭后，新用户无法创建账号。</span></div>
            <label class="switch"><input type="checkbox" name="registrationOpen" ${settings.registrationOpen !== false ? 'checked' : ''}><i></i></label>
          </div>
        </div>
      </div>
      <div class="setting-row" style="grid-column:1/-1">
        <div class="form-actions">
          <button class="btn btn--cinnabar" type="submit">保存设置</button>
          <span class="faint" style="font-size:11px">改动立即生效，并写入操作日志。</span>
        </div>
        <div class="form-error" hidden></div>
      </div>
    </form>`;
}

function auditPage(data) {
  return `
    <div class="card card-pad">
      <div class="audit-list">
        ${
          data.entries.length
            ? data.entries
                .map(
                  (entry) => `
                    <div class="audit-item">
                      <time>${escapeHtml(entry.when)}</time>
                      <b>${escapeHtml(entry.actorName || '系统')}</b>
                      <span>${escapeHtml(entry.detail || entry.action)}${entry.ip ? ` <span class="faint">· ${escapeHtml(entry.ip)}</span>` : ''}</span>
                    </div>`,
                )
                .join('')
            : '<div class="review-empty"><h3>还没有记录</h3></div>'
        }
      </div>
    </div>`;
}

function characterBlock(key, label, lines) {
  return `
    <section class="card card-pad character-editor">
      <div class="card-head" style="padding:0 0 14px;border-bottom:1px solid var(--line)">
        <div><h3>${label}</h3><p>每行一句。第一次点击说「首次台词」，之后按对应顺序推进。</p></div>
        <span class="role-badge">${key}</span>
      </div>
      <div class="character-editor__grid">
        <label class="field"><span class="field-label">首次台词</span><input class="input" name="${key}.intro" value="${escapeHtml(lines.intro)}" maxlength="160"></label>
        <label class="field"><span class="field-label">顺序台词 <span class="faint">（每行一句，按顺序）</span></span><textarea class="textarea" name="${key}.sequence" rows="${Math.max(3, lines.sequence.length)}">${escapeHtml(lines.sequence.join('\n'))}</textarea></label>
        <label class="field"><span class="field-label">平时随机台词 <span class="faint">（每行一句）</span></span><textarea class="textarea" name="${key}.idle" rows="${Math.max(3, lines.idle.length)}">${escapeHtml(lines.idle.join('\n'))}</textarea></label>
      </div>
    </section>`;
}

function charactersPage(characters) {
  return `
    <form data-characters-form class="stack">
      <div class="status-banner" style="margin-bottom:4px">
        <div>${icon('book')}</div>
        <div><strong>只有屿主可以修改</strong><span class="muted">保存后所有玩家点击角色时立即使用新台词。</span></div>
      </div>
      ${characterBlock('guard', '守卫 · 七日淬炼', characters.guard)}
      ${characterBlock('painter', '作品管理员 · 发布作品', characters.painter)}
      ${characterBlock('priest', '神父 · 许愿池', characters.priest)}
      ${characterBlock('tyrant', '屿主 · 朝拜', characters.tyrant)}
      ${characterBlock('executioner', '刽子手 · 处刑台', characters.executioner)}
      <div class="form-actions"><button class="btn btn--cinnabar" type="submit">保存全部台词</button></div>
      <div class="form-error" hidden></div>
    </form>`;
}

function bindCharacters(root) {
  const form = root.querySelector('[data-characters-form]');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const readLines = (name) =>
      form[name].value
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    const characters = {};
    for (const key of ['guard', 'painter', 'priest', 'tyrant', 'executioner']) {
      characters[key] = {
        intro: form[`${key}.intro`].value.trim(),
        sequence: readLines(`${key}.sequence`),
        idle: readLines(`${key}.idle`),
      };
    }
    setBusy(button, true, '保存中…');
    try {
      await api('/api/admin/characters', { method: 'POST', body: { characters } });
      toast('角色台词已保存。', 'success');
      await renderAdmin(root, new URLSearchParams({ tab: 'characters' }));
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });
}

function npcsPage(data) {
  const list = data && Array.isArray(data.npcs) ? data.npcs : [];
  return `
    <div class="stack">
      <section class="card card-pad">
        <div class="card-head" style="padding:0 0 14px;border-bottom:1px solid var(--line)">
          <div><h3>创建 NPC</h3><p>NPC 是受屿主控制的创作身份，只需要一个名字；其他岛民不能封禁、降职或删除。</p></div>
        </div>
        <form class="admin-toolbar" data-npc-create style="margin-top:14px">
          <input class="input" name="nickname" placeholder="NPC 展示昵称" maxlength="24" required>
          <button class="btn btn--cinnabar btn--small" type="submit">创建 NPC</button>
        </form>
        <p class="faint" style="font-size:10.5px;margin-top:8px">NPC 不需要账号和密码。创建后点「以 NPC 身份使用」即可代替它发帖、点赞和评论；退出 NPC 模式后回到屿主账号。</p>
        <div class="form-error" hidden></div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>NPC 身份</h3><p>共 ${list.length} 个。屿主可以修改昵称、以它发帖点赞或删除。</p></div></div>
        <div class="card-body">
          ${
            list.length
              ? `<div class="npc-list">${list
                  .map(
                    (npc) => `<div class="npc-row">
                      <div><strong>${escapeHtml(npc.nickname)}</strong><small>NPC · ${npc.status === 'banned' ? '已封禁' : '正常'} · ${formatDate(npc.createdAt)}</small></div>
                      <div class="cell-actions">
                        <button class="link-btn" type="button" data-npc-act="${npc.id}">以 NPC 身份使用</button>
                        <button class="link-btn" type="button" data-npc-edit="${npc.id}" data-nickname="${escapeHtml(npc.nickname)}">改昵称</button>
                        <button class="link-btn link-btn--danger" type="button" data-npc-delete="${npc.id}">删除 NPC</button>
                      </div>
                    </div>`,
                  )
                  .join('')}</div>`
              : '<p class="faint" style="font-size:11px">还没有 NPC 账号。</p>'
          }
        </div>
      </section>
    </div>`;
}

function bindNpcs(root) {
  const create = root.querySelector('[data-npc-create]');
  if (create) {
    create.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = create.querySelector('button[type="submit"]');
      setBusy(button, true, '创建中…');
      try {
        await api('/api/admin/npcs', {
          method: 'POST',
          body: { nickname: create.nickname.value.trim() },
        });
        toast('NPC 已创建。', 'success');
        await renderAdmin(root, new URLSearchParams({ tab: 'npcs' }));
      } catch (error) {
        const box = root.querySelector('.form-error');
        box.textContent = error.message;
        box.hidden = false;
        setBusy(button, false);
      }
    });
  }
  root.querySelectorAll('[data-npc-act]').forEach((button) => {
    button.addEventListener('click', async () => {
      setBusy(button, true, '切换中…');
      try {
        await api(`/api/admin/npcs/${button.dataset.npcAct}/act`, { method: 'POST' });
        await refreshMe();
        window.Huiyu?.refreshShell?.();
        navigate('/studio');
        toast('已切换为 NPC 身份。', 'success');
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
  root.querySelectorAll('[data-npc-edit]').forEach((button) => {
    button.addEventListener('click', () => {
      openModal({
        title: '修改 NPC',
        body: `<form class="wish-form" data-npc-edit-form><div class="field"><label>昵称</label><input class="input" name="nickname" value="${button.dataset.nickname}" maxlength="24" required></div><div class="form-error" hidden></div><div class="form-actions"><button class="btn btn--cinnabar" type="submit">保存</button></div></form>`,
        onMount(modal, close) {
          const form = modal.querySelector('[data-npc-edit-form]');
          form.addEventListener('submit', async (event) => {
            event.preventDefault();
            setBusy(form.querySelector('button'), true, '保存中…');
            try {
              await api(`/api/admin/npcs/${button.dataset.npcEdit}`, { method: 'PATCH', body: { nickname: form.nickname.value.trim() } });
              close();
              toast('NPC 已更新。', 'success');
              await renderAdmin(root, new URLSearchParams({ tab: 'npcs' }));
            } catch (error) {
              form.querySelector('.form-error').textContent = error.message;
              form.querySelector('.form-error').hidden = false;
              setBusy(form.querySelector('button'), false);
            }
          });
        },
      });
    });
  });
  root.querySelectorAll('[data-npc-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: '删除这个 NPC？', message: 'NPC 账号及其作品、打卡、评论和私信都会被删除，不可恢复。', confirmText: '删除 NPC', danger: true });
      if (!ok) return;
      setBusy(button, true);
      try {
        await api(`/api/admin/npcs/${button.dataset.npcDelete}`, { method: 'DELETE' });
        toast('NPC 已删除。', 'success');
        await renderAdmin(root, new URLSearchParams({ tab: 'npcs' }));
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
}

function appearancePage(appearance) {
  const a = appearance || {};
  return `
    <form class="stack" data-appearance-form data-hero-image="${escapeHtml(a.heroImage || '')}" data-logo="${escapeHtml(a.logo || '')}">
      <section class="card card-pad">
        <div class="card-head" style="padding:0 0 14px;border-bottom:1px solid var(--line)"><div><h3>颜色与形状</h3><p>保存后全站立即生效。</p></div></div>
        <div class="appearance-grid">
          <label class="field"><span class="field-label">页面背景</span><input type="color" name="backgroundColor" value="${escapeHtml(a.backgroundColor || '#050506')}"></label>
          <label class="field"><span class="field-label">卡片背景</span><input type="color" name="cardColor" value="${escapeHtml(a.cardColor || '#0c0c0f')}"></label>
          <label class="field"><span class="field-label">正文文字</span><input type="color" name="textColor" value="${escapeHtml(a.textColor || '#f1e9da')}"></label>
          <label class="field"><span class="field-label">次要文字</span><input type="color" name="mutedColor" value="${escapeHtml(a.mutedColor || '#a89f92')}"></label>
          <label class="field"><span class="field-label">强调色</span><input type="color" name="accentColor" value="${escapeHtml(a.accentColor || '#c9bca7')}"></label>
          <label class="field"><span class="field-label">圆角大小 <span class="faint">0–40</span></span><input class="input" type="number" name="radius" min="0" max="40" value="${Number.isFinite(a.radius) ? a.radius : 3}"></label>
        </div>
      </section>
      <section class="card card-pad">
        <div class="card-head" style="padding:0 0 14px;border-bottom:1px solid var(--line)"><div><h3>首页与标志</h3><p>首页大标题留空就使用默认标题。</p></div></div>
        <div class="appearance-grid">
          <label class="field appearance-grid__wide"><span class="field-label">首页大标题 <span class="faint">用换行分行</span></span><textarea class="textarea" name="heroTitle" rows="2" maxlength="120">${escapeHtml(a.heroTitle || '')}</textarea></label>
          <div class="field"><span class="field-label">首页背景图</span><label class="upload-plus" title="上传首页背景图"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="heroImage" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label></div>
          <div class="field"><span class="field-label">站点 Logo</span><label class="upload-plus" title="上传站点 Logo"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="logo" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label></div>
        </div>
        <div class="appearance-previews">
          ${a.heroImage ? `<div><span class="faint">当前背景</span><img src="${escapeHtml(a.heroImage)}" alt=""></div>` : ''}
          ${a.logo ? `<div><span class="faint">当前 Logo</span><img src="${escapeHtml(a.logo)}" alt=""></div>` : ''}
        </div>
      </section>
      <div class="form-error" hidden></div>
      <div class="form-actions"><button class="btn btn--cinnabar" type="submit">保存外观</button></div>
    </form>`;
}

function bindAppearance(root) {
  const form = root.querySelector('[data-appearance-form]');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '保存中…');
    try {
      const heroFile = form.heroImage.files[0];
      const logoFile = form.logo.files[0];
      const appearance = {
        backgroundColor: form.backgroundColor.value,
        cardColor: form.cardColor.value,
        textColor: form.textColor.value,
        mutedColor: form.mutedColor.value,
        accentColor: form.accentColor.value,
        radius: Number(form.radius.value),
        heroTitle: form.heroTitle.value.trim(),
        heroImage: heroFile ? await fileToDataUrl(heroFile) : form.dataset.heroImage || '',
        logo: logoFile ? await fileToDataUrl(logoFile) : form.dataset.logo || '',
      };
      const result = await api('/api/admin/appearance', { method: 'POST', body: { appearance } });
      state.appearance = result.appearance;
      applyAppearance(result.appearance);
      window.Huiyu?.refreshShell?.();
      toast('外观已保存。', 'success');
      await renderAdmin(root, new URLSearchParams({ tab: 'appearance' }));
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });
}

function announcementPage(data) {
  const active = data && data.active;
  const list = (data && data.list) || [];
  return `
    <section class="card card-pad">
      <div class="card-head" style="padding:0 0 14px;border-bottom:1px solid var(--line)">
        <div><h3>发布公告</h3><p>用户打开网站时会看到弹窗；确认后不再弹出。</p></div>
      </div>
      <form class="settings-form" data-announcement-form style="margin-top:16px">
        <div class="field"><label for="announcement-title">标题 <span class="req">*</span></label><input class="input" id="announcement-title" name="title" maxlength="80" required></div>
        <div class="field"><label for="announcement-content">内容 <span class="req">*</span></label><textarea class="textarea" id="announcement-content" name="content" maxlength="5000" rows="8" required></textarea></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">发布公告</button></div>
        <div class="form-error" hidden></div>
      </form>
      ${
        active
          ? `<div class="status-banner" style="margin-top:20px"><div>${icon('bell')}</div><div><strong>当前公告：${escapeHtml(active.title)}</strong><span class="muted">${escapeHtml(active.content.slice(0, 120))}</span></div></div><div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn--ghost btn--small" type="button" data-preview-announcement>预览弹窗</button><button class="btn btn--danger btn--small" type="button" data-cancel-announcement="${escapeHtml(active.id)}">取消公告</button></div>`
          : '<p class="faint" style="margin-top:18px">当前没有生效中的公告。</p>'
      }
    </section>
    <section class="card card-pad" style="margin-top:18px">
      <div class="card-head" style="padding:0 0 14px;border-bottom:1px solid var(--line)"><div><h3>公告记录</h3><p>已取消的公告也会保留记录。</p></div></div>
      <div class="stack" style="margin-top:14px">
        ${
          list.length
            ? list.map((item) => `<div class="announcement-row"><div><strong>${escapeHtml(item.title)}</strong><span>${item.active ? '生效中' : `已取消 · ${formatDate(item.cancelledAt || item.createdAt)}`}</span></div><p>${escapeHtml(item.content)}</p></div>`).join('')
            : '<p class="faint">还没有发布过公告。</p>'
        }
      </div>
    </section>`;
}

function bindAnnouncement(root, data) {
  const form = root.querySelector('[data-announcement-form]');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      await api('/api/announcements', {
        method: 'POST',
        body: { title: form.title.value.trim(), content: form.content.value.trim() },
      });
      toast('公告已发布。', 'success');
      await renderAdmin(root, new URLSearchParams({ tab: 'announcement' }));
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });
  root.querySelector('[data-preview-announcement]')?.addEventListener('click', () => {
    const active = data && data.active;
    if (!active) return;
    openModal({
      title: active.title,
      subtitle: '公告预览',
      wide: true,
      body: `<div class="announcement-content">${escapeHtml(active.content).replace(/\n/g, '<br>')}</div>`,
    });
  });
  root.querySelector('[data-cancel-announcement]')?.addEventListener('click', async (event) => {
    const id = event.currentTarget.dataset.cancelAnnouncement;
    const ok = await confirmDialog({
      title: '取消这条公告？',
      message: '用户将不再看到这条公告，记录会保留。',
      confirmText: '取消公告',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast('公告已取消。', 'success');
      await renderAdmin(root, new URLSearchParams({ tab: 'announcement' }));
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

function banRoleLabel(role) {
  return role === 'system' ? '系统' : roleLabel(role);
}

function appealStatusLabel(status) {
  return status === 'pending' ? '待审核' : status === 'approved' ? '已通过' : '已驳回';
}

function banAppealCard(appeal) {
  const user = appeal.user;
  return `<div class="ban-appeal-card">
    <div class="ban-appeal-card__head">
      ${user ? avatarHtml(user, 'avatar--sm') : ''}
      <div class="ban-appeal-card__user">
        <strong>${escapeHtml(user ? user.nickname : '已注销用户')}</strong>
        <span>${escapeHtml(user ? roleLabel(user.role) : '')} · ${relativeTime(appeal.createdAt)}提交</span>
      </div>
      <span class="status-chip ${appeal.status === 'pending' ? 'status-chip--pending' : appeal.status === 'approved' ? 'status-chip--approved' : 'status-chip--rejected'}">${appealStatusLabel(appeal.status)}</span>
    </div>
    <p class="ban-appeal-card__reason">${escapeHtml(appeal.reason)}</p>
    ${appeal.reviewNote ? `<small class="ban-appeal-card__note">审核说明：${escapeHtml(appeal.reviewNote)}${appeal.reviewedByName ? ` · ${escapeHtml(appeal.reviewedByName)}` : ''}</small>` : ''}
    ${appeal.status === 'pending' ? `<div class="cell-actions ban-appeal-card__actions">
      <button class="btn btn--cinnabar btn--small" type="button" data-appeal-decision="approve" data-id="${escapeHtml(appeal.id)}">撤销封号</button>
      <button class="btn btn--ghost btn--small" type="button" data-appeal-decision="reject" data-id="${escapeHtml(appeal.id)}">驳回申诉</button>
    </div>` : ''}
  </div>`;
}

function bansPage(data) {
  const bannedUsers = Array.isArray(data.bannedUsers) ? data.bannedUsers : [];
  const appeals = Array.isArray(data.appeals) ? data.appeals : [];
  const pending = appeals.filter((appeal) => appeal.status === 'pending');
  const history = appeals.filter((appeal) => appeal.status !== 'pending').slice(0, 20);
  return `
    <div class="admin-stats">
      <div class="admin-stat"><b>${bannedUsers.length}</b><span>封禁中的账号</span></div>
      <div class="admin-stat"><b>${pending.length}</b><span>待审核申诉</span></div>
      <div class="admin-stat"><b>${appeals.length}</b><span>申诉记录</span></div>
    </div>
    <div class="ban-management-grid">
      <section class="ban-management-section">
        <div class="section-head"><div><h2>待审核申诉</h2><p>用户提交后会通知屿主和宰相，通过后立即撤销封号。</p></div></div>
        ${pending.length ? pending.map(banAppealCard).join('') : `<p class="ban-management-empty">${icon('shield')} 目前没有待审核的申诉。</p>`}
      </section>
      <section class="ban-management-section">
        <div class="section-head"><div><h2>封禁中的账号</h2><p>可以查看是谁封的号，也可以直接解封。</p></div></div>
        ${
          bannedUsers.length
            ? bannedUsers
                .map(({ user, banInfo }) => `<div class="ban-user-card">
                  ${avatarHtml(user, 'avatar--sm')}
                  <div class="ban-user-card__main">
                    <strong>${escapeHtml(user.nickname)}</strong>
                    <span>${escapeHtml(roleLabel(user.role))}</span>
                    <p>封禁原因：${escapeHtml(banInfo.reason || '未填写')}</p>
                    <small>封禁人：${escapeHtml(banInfo.byName || '管理团队')}${banInfo.byRole ? ` · ${escapeHtml(banRoleLabel(banInfo.byRole))}` : ''}</small>
                    <small>封禁时间：${formatDate(banInfo.at, true) || '—'}${banInfo.until ? ` · 到期：${formatDate(banInfo.until, true)}` : ''}</small>
                  </div>
                  <button class="btn btn--ghost btn--small" type="button" data-ban-unban="${escapeHtml(user.id)}">解封</button>
                </div>`)
                .join('')
            : `<p class="ban-management-empty">${icon('shield')} 目前没有被封禁的账号。</p>`
        }
      </section>
    </div>
    ${
      history.length
        ? `<section class="ban-management-history">
            <div class="section-head"><div><h2>申诉记录</h2><p>最近 20 条已处理的申诉。</p></div></div>
            ${history.map(banAppealCard).join('')}
          </section>`
        : ''
    }`;
}

function bindBans(root) {
  root.querySelectorAll('[data-appeal-decision]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.dataset.id;
      const decision = button.dataset.appealDecision;
      button.disabled = true;
      try {
        if (decision === 'approve') {
          const ok = await confirmDialog({
            title: '撤销该账号的封号？',
            message: '通过申诉后，账号会恢复正常使用，并通知对方。',
            confirmText: '撤销封号',
          });
          if (!ok) {
            button.disabled = false;
            return;
          }
          await api(`/api/admin/appeals/${encodeURIComponent(id)}/decide`, {
            method: 'POST',
            body: { decision: 'approve', note: '' },
          });
          toast('已撤销封号并恢复账号。', 'success');
        } else {
          const note = await promptDialog({
            title: '驳回申诉',
            message: '对方会看到驳回说明。',
            label: '驳回说明',
            placeholder: '请填写原因…',
            required: true,
            confirmText: '驳回申诉',
          });
          if (!note) {
            button.disabled = false;
            return;
          }
          await api(`/api/admin/appeals/${encodeURIComponent(id)}/decide`, {
            method: 'POST',
            body: { decision: 'reject', note },
          });
          toast('已驳回申诉。', 'success');
        }
        await renderAdmin(root, new URLSearchParams('tab=bans'));
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  });
  root.querySelectorAll('[data-ban-unban]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.dataset.banUnban;
      const ok = await confirmDialog({
        title: '解除这个账号的封禁？',
        message: '账号会恢复正常使用，IP 异常记录会清空。',
        confirmText: '确认解封',
      });
      if (!ok) return;
      button.disabled = true;
      try {
        await api(`/api/admin/users/${encodeURIComponent(id)}/unban`, { method: 'POST' });
        toast('账号已恢复。', 'success');
        await renderAdmin(root, new URLSearchParams('tab=bans'));
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  });
}

function appointmentStatusLabel(status) {
  return status === 'pending' ? '待审批' : status === 'approved' ? '已通过' : '已驳回';
}

function appointmentCard(item) {
  const user = item.user;
  const nominator = item.nominator;
  return `<div class="ban-appeal-card moderator-appointment-card">
    <div class="ban-appeal-card__head">
      ${user ? avatarHtml(user, 'avatar--sm') : ''}
      <div class="ban-appeal-card__user">
        <strong>${escapeHtml(user ? user.nickname : '已注销用户')}</strong>
        <span>${escapeHtml(user ? roleLabel(user.role) : '')} · ${relativeTime(item.createdAt)}提交</span>
      </div>
      <span class="status-chip ${item.status === 'pending' ? 'status-chip--pending' : item.status === 'approved' ? 'status-chip--approved' : 'status-chip--rejected'}">${appointmentStatusLabel(item.status)}</span>
    </div>
    <p class="ban-appeal-card__reason">提名封臣：${escapeHtml(nominator ? nominator.nickname : item.nominatedByName || '封臣')}${nominator ? ` · ${escapeHtml(roleLabel(nominator.role))}` : ''}</p>
    ${item.reviewNote ? `<small class="ban-appeal-card__note">审批说明：${escapeHtml(item.reviewNote)}${item.reviewerName ? ` · ${escapeHtml(item.reviewerName)}` : ''}</small>` : ''}
    ${item.status === 'pending' ? `<div class="cell-actions ban-appeal-card__actions">
      <button class="btn btn--cinnabar btn--small" type="button" data-appointment-decision="approve" data-id="${escapeHtml(item.id)}">通过任命</button>
      <button class="btn btn--ghost btn--small" type="button" data-appointment-decision="reject" data-id="${escapeHtml(item.id)}">驳回</button>
    </div>` : ''}
  </div>`;
}

function appointmentsPage(data) {
  const items = Array.isArray(data.items) ? data.items : [];
  const pending = items.filter((item) => item.status === 'pending');
  const history = items.filter((item) => item.status !== 'pending').slice(0, 20);
  return `
    <div class="admin-stats">
      <div class="admin-stat"><b>${pending.length}</b><span>待审批任命</span></div>
      <div class="admin-stat"><b>${items.length}</b><span>全部任命申请</span></div>
    </div>
    <section class="ban-management-section">
      <div class="section-head"><div><h2>待审批的审核员任命</h2><p>封臣提名后，需要宰相或屿主通过，才会正式成为审核员。</p></div></div>
      ${pending.length ? pending.map(appointmentCard).join('') : `<p class="ban-management-empty">${icon('shield')} 目前没有待审批的审核员任命。</p>`}
    </section>
    ${
      history.length
        ? `<section class="ban-management-history"><div class="section-head"><div><h2>审批记录</h2><p>最近 20 条已处理的审核员任命。</p></div></div>${history.map(appointmentCard).join('')}</section>`
        : ''
    }`;
}

function bindAppointments(root) {
  root.querySelectorAll('[data-appointment-decision]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.dataset.id;
      const decision = button.dataset.appointmentDecision;
      button.disabled = true;
      try {
        let note = '';
        if (decision === 'approve') {
          const ok = await confirmDialog({
            title: '通过这份审核员任命？',
            message: '通过后对方会立即成为审核员，可以进入审核台。',
            confirmText: '通过任命',
          });
          if (!ok) {
            button.disabled = false;
            return;
          }
        } else {
          note = await promptDialog({
            title: '驳回审核员任命',
            message: '请填写驳回说明，提名的封臣会收到通知。',
            label: '驳回说明',
            placeholder: '请填写原因…',
            required: true,
            confirmText: '驳回',
          });
          if (!note) {
            button.disabled = false;
            return;
          }
        }
        const result = await api(`/api/admin/moderator-appointments/${encodeURIComponent(id)}/decide`, {
          method: 'POST',
          body: { decision, note },
        });
        toast(result.message || (decision === 'approve' ? '审核员任命已通过。' : '审核员任命已驳回。'), 'success');
        await renderAdmin(root, new URLSearchParams('tab=appointments'));
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  });
}

export async function renderAdmin(root, query) {
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开管理档案…')}</div>`;
  const isOwner = Boolean(state.me && state.me.role === 'admin');
  const isChancellor = state.me && state.me.role === 'chancellor';
  const visibleTabs = TABS.filter((item) => {
    if (['settings', 'characters', 'npcs', 'appearance'].includes(item.key)) return isOwner;
    if (item.key === 'announcement') return isOwner || isChancellor;
    if (item.key === 'bans' || item.key === 'appointments') return isOwner || isChancellor;
    return true;
  });
  let tab = query.get('tab') || 'users';
  if (!visibleTabs.some((item) => item.key === tab)) tab = 'users';
  const page = query.get('page') || '1';
  const q = query.get('q') || '';
  const role = query.get('role') || '';
  const status = query.get('status') || '';

  const userParams = new URLSearchParams({ page, pageSize: '30' });
  if (q) userParams.set('q', q);
  if (role) userParams.set('role', role);
  if (status) userParams.set('status', status);

  const postParams = new URLSearchParams({ page, pageSize: '30' });
  if (q) postParams.set('q', q);
  if (status) postParams.set('status', status);

  try {
    const requests = [api(`/api/admin/users?${userParams.toString()}`)];
    if (tab === 'posts') requests.push(api(`/api/admin/posts?${postParams.toString()}`));
    if (tab === 'settings' && isOwner) requests.push(api('/api/admin/settings'));
    if (tab === 'characters' && isOwner) requests.push(api('/api/characters'));
    if (tab === 'npcs' && isOwner) requests.push(api('/api/admin/npcs'));
    if (tab === 'appearance' && isOwner) requests.push(api('/api/appearance'));
    if (tab === 'announcement') requests.push(api('/api/announcements'));
    if (tab === 'bans') requests.push(api('/api/admin/bans'));
    if (tab === 'appointments') requests.push(api('/api/admin/moderator-appointments'));
    if (tab === 'audit') requests.push(api('/api/admin/audit?pageSize=60'));
    const [users, extra] = await Promise.all(requests);
    if (!root.isConnected) return;
    const settings = tab === 'settings' ? extra.settings : null;
    const characters = tab === 'characters' ? extra.characters : null;
    const npcs = tab === 'npcs' ? extra : null;
    const appearance = tab === 'appearance' ? extra.appearance : null;
    const announcement = tab === 'announcement' ? extra : null;
    const audit = tab === 'audit' ? extra : null;
    const bans = tab === 'bans' ? extra : null;
    const appointments = tab === 'appointments' ? extra : null;
    const posts = tab === 'posts' ? extra : null;

    root.innerHTML = `
      <div class="page container">
        <div class="page-head">
          <div>
            <span class="eyebrow">${isOwner ? 'Island keeper' : 'Island warden'}</span>
            <h1>管理后台</h1>
            <p></p>
          </div>
          <div class="page-head__side">${roleBadges(state.me)}<div style="margin-top:8px"><a class="link-btn" href="#/review">进入审核台</a></div></div>
        </div>
        ${
          isOwner
            ? `<div class="status-banner" style="margin-bottom:22px">
                <div>${icon('shield')}</div>
                <div>
                  <strong>安全提醒</strong>
                  <span class="muted">初始密码只用于第一次登录，请到「账号设置」修改。公开部署时请配置 HTTPS 与反向代理。</span>
                </div>
              </div>`
            : ''
        }
        <div class="tabs">
          ${visibleTabs.map((item) => `<a class="tab ${tab === item.key ? 'is-active' : ''}" href="#/admin?tab=${item.key}">${item.label}</a>`).join('')}
        </div>
        ${tab === 'users' ? usersPage(users, query) : tab === 'posts' ? postsPage(posts, query) : tab === 'bans' ? bansPage(bans) : tab === 'appointments' ? appointmentsPage(appointments) : tab === 'settings' ? settingsPage(settings) : tab === 'characters' ? charactersPage(characters) : tab === 'npcs' ? npcsPage(npcs) : tab === 'appearance' ? appearancePage(appearance) : tab === 'announcement' ? announcementPage(announcement) : auditPage(audit)}
      </div>`;

    if (tab === 'users') bindUsers(root, query);
    if (tab === 'posts') bindPosts(root, query);
    if (tab === 'settings') bindSettings(root);
    if (tab === 'characters') bindCharacters(root);
    if (tab === 'npcs') bindNpcs(root);
    if (tab === 'appearance') bindAppearance(root);
    if (tab === 'announcement') bindAnnouncement(root, announcement);
    if (tab === 'bans') bindBans(root);
    if (tab === 'appointments') bindAppointments(root);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('管理档案打不开', error.message)}</div>`;
  }
}

function bindPosts(root, query) {
  const filter = root.querySelector('[data-post-filter]');
  if (filter) {
    filter.addEventListener('submit', (event) => {
      event.preventDefault();
      const params = new URLSearchParams({ tab: 'posts' });
      const q = filter.q.value.trim();
      if (q) params.set('q', q);
      if (filter.status.value) params.set('status', filter.status.value);
      window.location.hash = `/admin?${params.toString()}`;
    });
  }
  const table = root.querySelector('.table-wrap');
  if (!table) return;
  table.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-admin-post]');
    if (!button) return;
    const ok = await confirmDialog({
      title: `删除《${button.dataset.title}》？`,
      message: '作品会立即从画廊和作者的作品列表移除，这个操作不可恢复。',
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/posts/${encodeURIComponent(button.dataset.deleteAdminPost)}`, { method: 'DELETE' });
      toast('作品已删除。', 'success');
      const next = new URLSearchParams({ tab: 'posts' });
      for (const key of ['q', 'status', 'page']) if (query.get(key)) next.set(key, query.get(key));
      await renderAdmin(root, next);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

function bindUsers(root, query) {
  const filter = root.querySelector('[data-user-filter]');
  if (filter) {
    filter.addEventListener('submit', (event) => {
      event.preventDefault();
      const params = new URLSearchParams({ tab: 'users' });
      const q = filter.q.value.trim();
      if (q) params.set('q', q);
      if (filter.role.value) params.set('role', filter.role.value);
      if (filter.status.value) params.set('status', filter.status.value);
      window.location.hash = `/admin?${params.toString()}`;
    });
  }

  const table = root.querySelector('.table-wrap');
  if (!table) return;
  table.querySelectorAll('[data-role-select]').forEach((select) => {
    select.addEventListener('change', async () => {
      const role = select.value;
      if (!role) return;
      const row = select.closest('tr');
      const name = row ? row.querySelector('.user-cell strong').textContent : '该岛民';
      const labels = { member: '岛民', lord: '封臣', chancellor: '宰相' };
      const ok = await confirmDialog({
        title: `将「${name}」的地位调整为${labels[role]}？`,
        message:
          role === 'lord'
      ? '封臣可以封禁账号、提名审核员（需宰相或屿主批准），但不能处置屿主和其他封臣。'
            : role === 'chancellor'
              ? '宰相可以管理宰相以下的事务。'
              : '只会调整地位，已有的教师、审核员职位会保留。',
        confirmText: '确认调整',
      });
      if (!ok) {
        select.value = '';
        return;
      }
      try {
        await api(`/api/admin/users/${select.dataset.roleSelect}/role`, {
          method: 'POST',
          body: { role },
        });
        toast(`已调整地位为${labels[role]}。`, 'success');
        await renderAdmin(root, query);
      } catch (error) {
        toast(error.message, 'error');
        select.value = '';
      }
    });
  });
  table.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-position-toggle]');
    if (!button) return;
    const id = button.dataset.id;
    const position = button.dataset.positionToggle;
    const enabled = button.dataset.enabled === 'true';
    const row = button.closest('tr');
    const name = row ? row.querySelector('.user-cell strong').textContent : '该岛民';
    const positionLabel = position === 'moderator' ? '审核员' : '教师';
    const byLord = state.me && state.me.role === 'lord';
    const ok = await confirmDialog({
      title: enabled
        ? position === 'moderator' && byLord
          ? `提交「${name}」的审核员任命申请？`
          : `任命「${name}」为${positionLabel}？`
        : `撤销「${name}」的${positionLabel}职位？`,
      message: enabled
        ? position === 'moderator' && byLord
          ? '申请会发送给宰相和屿主，只有他们通过后，对方才会正式成为审核员。'
          : position === 'moderator'
            ? '只增加审核员职位，对方原有地位和其他职位都会保留。'
            : '只增加教师职位，对方原有地位和其他职位都会保留。'
        : `只会撤销${positionLabel}职位，对方的地位和其他职位都会保留。`,
      confirmText: enabled ? (position === 'moderator' && byLord ? '提交审批' : '确认任命') : '确认撤销',
      danger: !enabled,
    });
    if (!ok) return;
    button.disabled = true;
    try {
      const result = await api(`/api/admin/users/${encodeURIComponent(id)}/positions`, {
        method: 'POST',
        body: { position, enabled },
      });
      toast(result.message || (enabled ? `已任命为${positionLabel}。` : `已撤销${positionLabel}职位。`), 'success');
      await renderAdmin(root, query);
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
  table.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    const row = button.closest('tr');
    const name = row ? row.querySelector('.user-cell strong').textContent : '该岛民';
    try {
      if (action === 'make-lord') {
        const ok = await confirmDialog({
          title: `册封「${name}」为封臣？`,
        message: '封臣可以封禁违规账号、提名审核员（需宰相或屿主批准），但不能处置屿主和其他封臣。只有屿主可以册封或撤销封臣。',
          confirmText: '确认册封',
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/role`, { method: 'POST', body: { role: 'lord' } });
        toast('已册封为封臣。', 'success');
      } else if (action === 'revoke-lord') {
        const ok = await confirmDialog({
          title: `撤销「${name}」的封臣身份？`,
          message: '对方将回到正式岛民，失去封禁和任命权限。',
          confirmText: '确认撤销',
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/role`, { method: 'POST', body: { role: 'member' } });
        toast('封臣身份已撤销。');
      } else if (action === 'promote') {
        const byLord = state.me && state.me.role === 'lord';
        const ok = await confirmDialog({
          title: byLord ? `提交「${name}」的审核员任命申请？` : `让「${name}」加入审核团队？`,
          message: byLord
            ? '申请会发送给宰相和屿主，只有他们通过后，对方才会正式成为审核员。'
            : '对方将获得审核打卡、作品与转正申请的权限。手动任命不需要满足 30 天发布条件。',
          confirmText: byLord ? '提交审批' : '确认任命',
        });
        if (!ok) return;
        const result = await api(`/api/admin/users/${id}/role`, { method: 'POST', body: { role: 'moderator' } });
        toast(result.message || (byLord ? '已提交审核员任命申请，等待宰相或屿主审批。' : '已加入审核团队。'), 'success');
      } else if (action === 'demote') {
        const ok = await confirmDialog({
          title: `将「${name}」转为正式岛民？`,
          message: '对方将失去审核台权限，已审核过的记录会保留。',
          confirmText: '确认调整',
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/role`, { method: 'POST', body: { role: 'member' } });
        toast('身份已调整。');
      } else if (action === 'restart-ritual') {
        const ok = await confirmDialog({
          title: `让「${name}」重新七日淬炼？`,
          message: '对方会回到预备岛民，打卡进度清零，需要重新完成七天并再次申请转正。作品、评论、私信等数据全部保留；如果之前被赦免，赦免资格也会取消。',
          confirmText: '重淬',
          danger: true,
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/restart-ritual`, { method: 'POST' });
        toast('已重新开启七日淬炼。', 'success');
      } else if (action === 'pardon') {
        const ok = await confirmDialog({
          title: `赦免「${name}」的七日打卡？`,
          message: '对方不需要完成七日淬炼，立刻解锁全部社区功能；如果还是预备岛民，会直接转为正式岛民。赦免不能撤销。',
          confirmText: '确认赦免',
          danger: true,
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/pardon`, { method: 'POST' });
        toast('已赦免七日打卡。', 'success');
      } else if (action === 'ban') {
        const reason = await promptDialog({
          title: `封禁「${name}」`,
          message: '账号会立即退出当前设备。被封用户仍可登录查看封禁信息并提交申诉，但暂时无法使用社区功能。请写清楚封禁原因。',
          label: '封禁原因',
          placeholder: '例如：盗用他人作品，多次提醒无效。',
          required: true,
          confirmText: '确认封禁',
        });
        if (!reason) return;
        await api(`/api/admin/users/${id}/ban`, { method: 'POST', body: { reason } });
        toast('账号已封禁。');
      } else if (action === 'unban') {
        const ok = await confirmDialog({
          title: `解除「${name}」的封禁？`,
          message: '账号将恢复正常登录，IP 异常记录会一并清空。',
          confirmText: '确认解封',
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/unban`, { method: 'POST' });
        toast('账号已恢复。');
      } else if (action === 'expel') {
        const ok = await confirmDialog({
          title: `驱逐「${name}」？`,
          message: '这会永久删除该账号本人，以及其作品、打卡、评论、私信、关注、许愿、馈赠、处刑记录等全部数据。账号和记录都无法恢复。',
          confirmText: '永久驱逐',
          danger: true,
        });
        if (!ok) return;
        await api(`/api/admin/users/${id}/expel`, { method: 'DELETE' });
        toast('账号及其全部记录已删除。');
      } else if (action === 'reset') {
        const ok = await confirmDialog({
          title: `重置「${name}」的密码？`,
          message: '当前所有登录会失效，并生成一个只显示一次的临时密码。',
          confirmText: '生成临时密码',
        });
        if (!ok) return;
        const result = await api(`/api/admin/users/${id}/reset-password`, { method: 'POST' });
        openModal({
          title: '临时密码',
          subtitle: `请把密码安全地交给 ${name}，关闭后不再显示。`,
          body: `<div style="padding:14px 16px;border-radius:10px;background:var(--gold-bg);text-align:center"><code style="font-family:var(--font-latin);font-size:22px;letter-spacing:.08em">${escapeHtml(result.tempPassword)}</code></div>
                 <p class="faint" style="font-size:11px;margin-top:12px">对方登录后应立刻在账号设置里修改密码。</p>`,
          footer: `<button class="btn btn--ghost btn--small" type="button" data-copy>复制</button>`,
          onMount(element) {
            const copy = element.querySelector('[data-copy]');
            copy.addEventListener('click', async () => {
              try {
                await navigator.clipboard.writeText(result.tempPassword);
                toast('已复制。', 'success');
              } catch {
                toast('复制失败，请手动选中密码。', 'error');
              }
            });
          },
        });
        return;
      }
      const nextQuery = new URLSearchParams({ tab: 'users' });
      for (const key of ['q', 'role', 'status', 'page']) {
        if (query.get(key)) nextQuery.set(key, query.get(key));
      }
      await renderAdmin(root, nextQuery);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

function bindSettings(root) {
  const form = root.querySelector('[data-settings-form]');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const body = {
        ipWindowMinutes: Number(form.ipWindowMinutes.value),
        ipDistinctLimit: Number(form.ipDistinctLimit.value),
        ipAutoBan: Boolean(form.ipAutoBan.checked),
        moderatorInactiveDays: Number(form.moderatorInactiveDays.value),
        autoPurgeUnstartedPending: Boolean(form.autoPurgeUnstartedPending.checked),
        unstartedPendingDays: Number(form.unstartedPendingDays.value),
        exemptAdminFromIpBan: form.exemptAdminFromIpBan.checked,
        reviewersCanReviewCheckins: form.reviewersCanReviewCheckins.checked,
        registrationOpen: form.registrationOpen.checked,
      };
      const data = await api('/api/admin/settings', { method: 'PATCH', body });
      toast('设置已保存。', 'success');
      if (state.site) state.site.constants = { ...state.site.constants, ...data.settings };
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
}
