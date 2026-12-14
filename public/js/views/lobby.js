import { api } from '../api.js';
import { state } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  formatDate,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  fileToDataUrl,
  confirmDialog,
} from '../ui.js';

function messageHtml(message) {
  return `
    <div class="lobby-message ${message.mine ? 'is-mine' : ''}">
      ${avatarHtml(message.author, 'avatar--sm')}
      <div class="lobby-message__body">
        <div class="lobby-message__meta"><strong>${escapeHtml(message.author ? message.author.nickname : '岛民')}</strong><time>${formatDate(message.createdAt, true)}</time></div>
        ${message.content ? `<p>${escapeHtml(message.content)}</p>` : ''}
        ${message.image ? `<img class="lobby-image" src="${escapeHtml(message.image)}" alt="">` : ''}
        ${message.canDelete ? `<button class="lobby-recall" type="button" data-lobby-delete="${message.id}" aria-label="撤回消息" title="撤回">${icon('trash')}</button>` : ''}
      </div>
    </div>`;
}

export async function renderLobby(root) {
  const approved = state.onboarding ? state.onboarding.approved : 0;
  if (state.me && state.me.role !== 'admin' && approved < 2) {
    root.innerHTML = `<div class="page container container--narrow">
      <div class="gallery-empty">
        <div class="seal">锁</div>
        <h3>聊天大厅还锁着</h3>
        <p>完成 2 天审核通过的打卡后解锁，你还差 ${2 - approved} 天。</p>
        <div style="margin-top:18px"><a class="btn btn--ghost btn--small" href="#/studio">去打卡</a></div>
      </div>
    </div>`;
    return;
  }
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在进入大厅…')}</div>`;
  let data;
  try {
    data = await api('/api/lobby');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('大厅暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head mobile-page-head">
        <a class="mobile-page-back" href="#/" aria-label="回到首页">${icon('arrow-left')}</a>
        <div><span class="eyebrow">Island lobby</span><h1>聊天大厅</h1></div>
        <div class="page-head__side"><button class="icon-btn" type="button" data-lobby-refresh aria-label="刷新大厅">${icon('refresh')}</button></div>
      </div>
      <section class="lobby-panel">
        <div class="lobby-messages" data-lobby-messages>
          ${data.messages.length ? data.messages.map(messageHtml).join('') : '<p class="faint" style="font-size:11px">大厅还没有人说话。</p>'}
        </div>
        <form class="lobby-form" data-lobby-form>
          <textarea class="textarea" name="content" maxlength="500" rows="2" placeholder="在大厅说点什么…"></textarea>
          <label class="compose-add lobby-image-button" aria-label="添加图片">${icon('plus')}<input type="file" name="image" accept="image/jpeg,image/png,image/webp" hidden></label>
          <button class="btn btn--cinnabar btn--small" type="submit">发送</button>
          <div class="form-error" hidden></div>
        </form>
      </section>
    </div>`;

  const messages = root.querySelector('[data-lobby-messages]');
  const scrollBottom = () => {
    if (messages) messages.scrollTop = messages.scrollHeight;
  };
  scrollBottom();
  root.querySelector('[data-lobby-refresh]')?.addEventListener('click', () => renderLobby(root));
  root.querySelectorAll('[data-lobby-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '撤回这条消息？',
        message: '撤回后大厅里将不再显示。',
        confirmText: '撤回',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/lobby/${button.dataset.lobbyDelete}`, { method: 'DELETE' });
        toast('消息已撤回。', 'success');
        await renderLobby(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  const form = root.querySelector('[data-lobby-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '发送中…');
    try {
      const file = form.image.files[0];
      const body = { content: form.content.value.trim() };
      if (file) body.image = await fileToDataUrl(file);
      await api('/api/lobby', { method: 'POST', body });
      await renderLobby(root);
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });

  let refreshing = false;
  const timer = window.setInterval(async () => {
    if (!root.isConnected || refreshing) {
      window.clearInterval(timer);
      return;
    }
    refreshing = true;
    try {
      const next = await api('/api/lobby');
      if (messages) {
        messages.innerHTML = next.messages.length
          ? next.messages.map(messageHtml).join('')
          : '<p class="faint" style="font-size:11px">大厅还没有人说话。</p>';
        scrollBottom();
      }
    } catch {
      window.clearInterval(timer);
    } finally {
      refreshing = false;
    }
  }, 5000);
}
