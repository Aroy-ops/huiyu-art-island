import { api } from '../api.js';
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
        <span class="guillotine__top"></span>
        <span class="guillotine__post guillotine__post--left"></span>
        <span class="guillotine__post guillotine__post--right"></span>
        <span class="guillotine__blade"></span>
        <div class="guillotine__head">${user ? avatarHtml(user, 'avatar--lg') : ''}</div>
        <span class="guillotine__block"></span>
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

function openExecutionForm(data, onDone) {
  const options = data.candidates
    .map((user) => `<option value="${user.id}">${escapeHtml(user.nickname)} · @${escapeHtml(user.username || '')}</option>`)
    .join('');
  openModal({
    title: '下达处刑',
    subtitle: '处刑等同于封号；到期会自动解除。处刑结果会在处刑台公开。',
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
  try {
    data = await api('/api/executions');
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
          <p>处刑等同于封号。只有宰相和屿主可以下达，结果对所有岛民公开；到期自动解除。</p>
        </div>
        <div class="page-head__side">
          ${data.canManage ? `<button class="btn btn--cinnabar" type="button" data-new-execution>下达处刑</button>` : ''}
        </div>
      </div>
      <div class="execution-grid">
        ${
          data.active.length
            ? data.active.map((item) => guillotineHtml(item, data.canManage)).join('')
            : emptyBlock('处刑台目前是空的', '没有被处刑的岛民。')
        }
      </div>
      <div class="section-head" style="margin-top:34px"><div><h2>处刑记录</h2><p>已经解除的处刑也会留在这里，所有人都可以查看。</p></div></div>
      <div class="execution-history">
        ${data.released.length ? data.released.map((item) => releasedRow(item, data.canManage)).join('') : '<p class="faint" style="font-size:11px">还没有已解除的处刑。</p>'}
      </div>
    </div>`;

  root.querySelector('[data-new-execution]')?.addEventListener('click', () => openExecutionForm(data, () => renderExecutions(root)));
  root.querySelectorAll('[data-guillotine]').forEach((card) => {
    card.addEventListener('click', () => {
      card.classList.remove('is-executing');
      // 强制重排，让连续点击也能重新播放
      void card.offsetWidth;
      card.classList.add('is-executing');
      setTimeout(() => card.classList.remove('is-executing'), 1100);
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
