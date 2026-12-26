import { api } from '../api.js';
import { loadCharacterLines, mountCharacter } from '../characters.js';
import { state, canFull } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  formatDate,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  openModal,
  confirmDialog,
  onboardingLockHtml,
} from '../ui.js';

function guillotineHtml(item, canManage) {
  const user = item.user;
  return `
    <article class="execution-card" data-guillotine>
      <div class="guillotine" aria-hidden="true">
        <div class="guillotine__head">${user ? avatarHtml(user, 'avatar--lg') : ''}</div>
        <img class="guillotine__frame" src="/guillotine-frame.webp?v=20261226webp" alt="">
        <span class="guillotine__rope"></span>
        <img class="guillotine__blade" src="/guillotine-blade.webp?v=20261226webp" alt="">
      </div>
      <div class="execution-info">
        <div class="execution-head">
          <strong>${user ? escapeHtml(user.nickname) : '未知岛民'}</strong>
          <span class="execution-status">执行中</span>
        </div>
        <p>${escapeHtml(item.reason)}</p>
        <div class="execution-meta">
          <span>处刑于 ${formatDate(item.executedAt, true)}</span>
          <span>解除于 ${formatDate(item.releaseAt, true)}</span>
        </div>
        ${canManage ? `<button class="btn btn--ghost btn--small" type="button" data-release-execution="${item.id}">提前解除</button>` : ''}
      </div>
    </article>`;
}

function releasedRow(item, canManage) {
  return `
    <div class="execution-history-row">
      <span>${item.user ? avatarHtml(item.user, 'avatar--sm') : ''}</span>
      <div><strong>${item.user ? escapeHtml(item.user.nickname) : '未知岛民'}</strong><p>${escapeHtml(item.reason)}</p></div>
      <span class="faint">${formatDate(item.executedAt)} → ${formatDate(item.releaseAt)}</span>
      ${canManage ? `<button class="link-btn link-btn--danger" type="button" data-delete-execution="${item.id}">删除记录</button>` : ''}
    </div>`;
}

function executionSearchRow(item) {
  const user = item.user;
  const active = item.status === 'active';
  return `
    <div class="execution-search-result">
      ${
        user
          ? `<a class="execution-search-result__avatar" href="#/u/${escapeHtml(user.id)}" aria-label="查看 ${escapeHtml(user.nickname)} 的主页">${avatarHtml(user, 'avatar--sm')}</a>`
          : `<span class="execution-search-result__avatar">${avatarHtml({ nickname: '?', hue: 14 }, 'avatar--sm')}</span>`
      }
      <div class="execution-search-result__main">
        <div class="execution-search-result__head">
          ${
            user
              ? `<a class="execution-search-result__name" href="#/u/${escapeHtml(user.id)}">${escapeHtml(user.nickname)}</a>`
              : '<strong class="execution-search-result__name">未知岛民</strong>'
          }
          <span class="execution-search-result__status ${active ? 'is-active' : ''}">${active ? '执行中' : '已解除'}</span>
        </div>
        <p class="execution-search-result__reason">${escapeHtml(item.reason)}</p>
        <div class="execution-search-result__meta">
          <span>处刑于 ${formatDate(item.executedAt, true)}</span>
          <span>${active ? `解除于 ${formatDate(item.releaseAt, true)}` : `已解除 ${formatDate(item.releasedAt || item.releaseAt, true)}`}</span>
        </div>
      </div>
    </div>`;
}

function executionSearchResultsHtml(data) {
  const records = Array.isArray(data.records) ? data.records : [];
  const users = Array.isArray(data.users) ? data.users : [];
  return `
    <div class="execution-search-results__head">
      <div>
        <span class="eyebrow">Search results</span>
        <h2>“${escapeHtml(data.query)}”的搜索结果</h2>
      </div>
      <button class="link-btn" type="button" data-clear-search>返回全部记录</button>
    </div>
    ${
      users.length
        ? `<div class="execution-search-users-wrap">
            <h3>被处刑的岛民 <span>${users.length}</span></h3>
            <div class="execution-search-users">
              ${users
                .map(
                  (user) =>
                    `<a class="execution-search-user" href="#/u/${escapeHtml(user.id)}">${avatarHtml(user, 'avatar--sm')}<span>${escapeHtml(user.nickname)}</span></a>`,
                )
                .join('')}
            </div>
          </div>`
        : ''
    }
    <div class="execution-search-records">
      <h3>处刑记录 <span>${records.length}</span></h3>
      ${
        records.length
          ? records.map(executionSearchRow).join('')
          : `<p class="execution-search-empty">没有找到相关的处刑记录或岛民。</p>`
      }
    </div>`;
}

function openExecutionForm(data, onDone) {
  const options = data.candidates
    .map((user) => `<option value="${user.id}">${escapeHtml(user.nickname)} · @${escapeHtml(user.username || '')}</option>`)
    .join('');
  openModal({
    title: '下达处刑',
    subtitle: '选择处刑时间。',
    wide: true,
    body: `
      <form class="wish-form" data-execution-form>
        <div class="field"><label>处刑对象 <span class="req">*</span></label><select class="select" name="userId" required><option value="">选择岛民…</option>${options}</select></div>
        <div class="field"><label>处刑原因 <span class="req">*</span></label><textarea class="textarea" name="reason" maxlength="500" required placeholder="写明公开在处刑台上的原因。"></textarea></div>
        <div class="field"><label>处刑时间 <span class="req">*</span></label><select class="select" name="days"><option value="1">1 天</option><option value="3" selected>3 天</option><option value="7">7 天</option><option value="30">30 天</option></select></div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">确认处刑</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-execution-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!form.userId.value) return;
        const ok = await confirmDialog({
          title: '确认公开处刑？',
          message: '对方会立即被封禁，头像、昵称和原因会显示在处刑台上，到期自动解除。',
          confirmText: '确认处刑',
          danger: true,
        });
        if (!ok) return;
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '执行中…');
        try {
          await api('/api/executions', {
            method: 'POST',
            body: { userId: form.userId.value, reason: form.reason.value.trim(), days: form.days.value },
          });
          close();
          toast('处刑已执行。', 'success');
          await onDone();
        } catch (error) {
          const box = form.querySelector('.form-error');
          box.textContent = error.message;
          box.hidden = false;
          setBusy(button, false);
        }
      });
    },
  });
}

export async function renderExecutions(root) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开处刑台…')}</div>`;
  let data;
  let characters;
  try {
    [data, characters] = await Promise.all([api('/api/executions'), loadCharacterLines()]);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('处刑台暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">The scaffold</span>
          <h1>处刑台</h1>
        </div>
        <div class="page-head__side">
          ${data.canManage ? `<button class="btn btn--cinnabar" type="button" data-new-execution>下达处刑</button>` : ''}
        </div>
      </div>
      <form class="execution-search" data-execution-search role="search">
        <input class="input" type="search" name="q" maxlength="80" autocomplete="off" placeholder="搜索岛民、用户名、处刑原因…" aria-label="搜索处刑记录">
        <button class="btn btn--ghost btn--small" type="submit">搜索</button>
        <button class="icon-btn execution-search__clear" type="button" data-execution-search-clear aria-label="清空搜索" hidden>×</button>
      </form>
      <div class="execution-search-results" data-execution-search-results hidden></div>
      <div data-executions-browse>
        <div class="execution-layout">
        <div class="execution-grid">
          ${
            data.active.length
              ? data.active.map((item) => guillotineHtml(item, data.canManage)).join('')
              : emptyBlock('处刑台目前是空的', '没有被处刑的岛民。')
          }
        </div>
        <aside class="executioner-stage">
          <div class="executioner-figure" data-character="executioner">
            <img src="/executioner.webp?v=1" alt="刽子手" loading="lazy" decoding="async">
          </div>
          <div class="executioner-caption">
            <span class="eyebrow">Executioner</span>
            <h2>刽子手</h2>
          </div>
        </aside>
        </div>
      <div class="section-head" style="margin-top:34px"><div><h2>处刑记录</h2></div></div>
      <div class="execution-history">
        ${data.released.length ? data.released.map((item) => releasedRow(item, data.canManage)).join('') : '<p class="faint" style="font-size:11px">还没有已解除的处刑。</p>'}
      </div>
      </div>
    </div>`;

  const executioner = root.querySelector('[data-character="executioner"]');
  if (executioner) mountCharacter(executioner, 'executioner', characters);

  const searchForm = root.querySelector('[data-execution-search]');
  const searchInput = searchForm?.querySelector('input[name="q"]');
  const searchResults = root.querySelector('[data-execution-search-results]');
  const searchClear = root.querySelector('[data-execution-search-clear]');
  const searchBrowse = root.querySelector('[data-executions-browse]');
  let searchTimer = null;
  let searchRequestId = 0;
  const resetExecutionSearch = (options = {}) => {
    searchRequestId += 1;
    clearTimeout(searchTimer);
    if (searchInput) searchInput.value = '';
    if (searchResults) {
      searchResults.hidden = true;
      searchResults.innerHTML = '';
    }
    if (searchClear) searchClear.hidden = true;
    if (searchBrowse) searchBrowse.hidden = false;
    if (options.focus) searchInput?.focus();
  };
  const runExecutionSearch = async (rawQuery) => {
    const query = String(rawQuery || '').trim();
    if (!query) {
      resetExecutionSearch();
      return;
    }
    const requestId = (searchRequestId += 1);
    if (searchClear) searchClear.hidden = false;
    try {
      const result = await api(`/api/executions/search?q=${encodeURIComponent(query)}`);
      if (requestId !== searchRequestId || !root.isConnected) return;
      if (searchResults) {
        searchResults.innerHTML = executionSearchResultsHtml(result);
        searchResults.hidden = false;
      }
      if (searchBrowse) searchBrowse.hidden = true;
    } catch (error) {
      if (requestId !== searchRequestId || !root.isConnected) return;
      if (searchResults) {
        searchResults.innerHTML = `<p class="execution-search-empty">${escapeHtml(error.message)}</p>`;
        searchResults.hidden = false;
      }
      if (searchBrowse) searchBrowse.hidden = false;
    }
  };
  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    clearTimeout(searchTimer);
    runExecutionSearch(searchInput ? searchInput.value : '');
  });
  searchInput?.addEventListener('input', () => {
    const query = searchInput.value.trim();
    if (searchClear) searchClear.hidden = !query;
    clearTimeout(searchTimer);
    if (!query) {
      resetExecutionSearch();
      return;
    }
    searchTimer = setTimeout(() => runExecutionSearch(query), 300);
  });
  searchClear?.addEventListener('click', () => resetExecutionSearch({ focus: true }));
  searchResults?.addEventListener('click', (event) => {
    if (event.target.closest('[data-clear-search]')) resetExecutionSearch({ focus: true });
  });

  root.querySelector('[data-new-execution]')?.addEventListener('click', () => openExecutionForm(data, () => renderExecutions(root)));
  root.querySelectorAll('[data-guillotine]').forEach((card) => {
    let animationTimer = null;
    card.addEventListener('click', () => {
      // 动画进行中忽略重复点击，保证一次点击能完整播放。
      if (card.classList.contains('is-executing')) return;
      card.classList.add('is-executing');
      animationTimer = window.setTimeout(() => {
        card.classList.remove('is-executing');
        animationTimer = null;
      }, 1100);
    });
  });
  root.querySelectorAll('[data-delete-execution]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '删除这条处刑记录？',
        message: '只会删除历史记录，不会改变任何账号当前的状态。删除后不可恢复。',
        confirmText: '删除记录',
        danger: true,
      });
      if (!ok) return;
      setBusy(button, true);
      try {
        await api(`/api/executions/${encodeURIComponent(button.dataset.deleteExecution)}`, { method: 'DELETE' });
        toast('处刑记录已删除。', 'success');
        await renderExecutions(root);
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
  root.querySelectorAll('[data-release-execution]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const ok = await confirmDialog({
        title: '提前解除处刑？',
        message: '账号会立即恢复，这条处刑会转入历史记录。',
        confirmText: '解除',
      });
      if (!ok) return;
      setBusy(button, true);
      try {
        await api(`/api/executions/${encodeURIComponent(button.dataset.releaseExecution)}/release`, { method: 'POST' });
        toast('处刑已解除。', 'success');
        await renderExecutions(root);
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
}
