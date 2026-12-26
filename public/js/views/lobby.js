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
} from '../ui.js';

function messageHtml(message) {
  return `
    <div class="lobby-message ${message.mine ? 'is-mine' : ''}" data-lobby-message="${escapeHtml(message.id)}" data-can-delete="${message.canDelete ? '1' : '0'}">
      ${avatarHtml(message.author, 'avatar--sm')}
      <div class="lobby-message__body">
        <div class="lobby-message__meta"><strong>${escapeHtml(message.author ? message.author.nickname : '岛民')}</strong><time>${formatDate(message.createdAt, true)}</time></div>
        ${message.content ? `<p>${escapeHtml(message.content)}</p>` : ''}
        ${message.image ? `<img class="lobby-image" src="${escapeHtml(message.image)}" alt="">` : ''}
      </div>
      ${message.canDelete ? `<button class="lobby-delete-trigger delete-fx" type="button" data-lobby-delete="${escapeHtml(message.id)}" aria-label="删除消息" title="删除消息">${icon('trash')}</button>` : ''}
    </div>`;
}

function markLobbyReadInUi() {
  state.lobbyUnread = 0;
  window.Huiyu?.clearLobbyUnread?.();
  document.querySelectorAll('[data-lobby-unread-dot]').forEach((dot) => dot.remove());
}

export async function renderLobby(root) {
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在进入大厅…')}</div>`;
  let data;
  try {
    data = await api('/api/lobby');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('大厅暂时打不开', error.message, '<button class="btn btn--ghost btn--small" type="button" data-lobby-retry>重新打开大厅</button>')}</div>`;
    root.querySelector('[data-lobby-retry]')?.addEventListener('click', () => renderLobby(root));
    return;
  }
  if (!root.isConnected) return;
  markLobbyReadInUi();
  let currentMessages = data.messages || [];
  root.innerHTML = `
    <div class="page lobby-page">
      <header class="lobby-page__head">
        <a class="lobby-back" href="#/" aria-label="回到首页">${icon('arrow-left')}</a>
        <h1>聊天大厅<span class="lobby-online-dot" aria-hidden="true"></span></h1>
        <button class="icon-btn" type="button" data-lobby-refresh aria-label="刷新大厅">${icon('refresh')}</button>
      </header>
      <section class="lobby-panel">
        <div class="lobby-messages" data-lobby-messages>
          ${data.messages.length ? data.messages.map(messageHtml).join('') : emptyBlock('大厅还没有人说话', '说第一句话吧。', '', 'lobby')}
        </div>
        <form class="lobby-form" data-lobby-form>
          <textarea class="textarea" name="content" maxlength="500" rows="1" placeholder="说点什么"></textarea>
          <button class="lobby-send" type="submit">发送</button>
          <label class="compose-add lobby-image-button" aria-label="添加图片">${icon('plus')}<input type="file" name="image" accept="image/jpeg,image/png,image/webp" hidden></label>
          <div class="form-error" hidden></div>
        </form>
      </section>
    </div>`;

  const messages = root.querySelector('[data-lobby-messages]');
  const scrollBottom = () => {
    if (messages) messages.scrollTop = messages.scrollHeight;
  };
  scrollBottom();
  markLobbyReadInUi();
  let pressTimer = null;
  let pressStart = null;
  let pressId = null;
  let timer = null;
  const clearPress = () => {
    if (pressTimer) window.clearTimeout(pressTimer);
    pressTimer = null;
    pressStart = null;
    pressId = null;
  };
  const onPointerMove = (event) => {
    if (!pressStart) return;
    if (Math.abs(event.clientX - pressStart.x) > 10 || Math.abs(event.clientY - pressStart.y) > 10) clearPress();
  };
  const onPointerUp = () => clearPress();
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerUp);
  const cleanup = () => {
    clearPress();
    if (timer) {
      window.clearInterval(timer);
      timer = null;
    }
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerUp);
  };
  const rerender = async () => {
    cleanup();
    await renderLobby(root);
  };
  root.querySelector('[data-lobby-refresh]')?.addEventListener('click', rerender);

  const deleteMessage = async (id) => {
    try {
      await api(`/api/lobby/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast('消息已删除。', 'success');
      await rerender();
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  // 长按气泡（电脑端右键）在气泡旁显示删除图标，点击图标直接删除。
  let deleteReadyId = null;
  const restoreDeleteTrigger = () => {
    if (!deleteReadyId) return;
    messages
      ?.querySelector(`[data-lobby-message="${CSS.escape(deleteReadyId)}"]`)
      ?.classList.add('is-delete-ready');
  };
  const showDeleteReady = (id) => {
    deleteReadyId = id;
    messages?.querySelectorAll('.lobby-message.is-delete-ready').forEach((item) => {
      item.classList.remove('is-delete-ready');
    });
    restoreDeleteTrigger();
  };
  const messageCanDelete = (id) => {
    const message = currentMessages.find((item) => item.id === id);
    return Boolean(message && message.canDelete);
  };
  const openDeleteOption = (id) => {
    if (!messageCanDelete(id)) return;
    if (navigator.vibrate) navigator.vibrate(18);
    showDeleteReady(id);
  };
  messages?.addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-lobby-delete]');
    if (!deleteButton) return;
    event.preventDefault();
    event.stopPropagation();
    showDeleteReady(null);
    await deleteMessage(deleteButton.dataset.lobbyDelete);
  });
  messages?.addEventListener('pointerdown', (event) => {
    const bubble = event.target.closest('.lobby-message__body');
    const item = bubble?.closest('.lobby-message');
    if (!item) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!messageCanDelete(item.dataset.lobbyMessage)) return;
    const point = event;
    clearPress();
    pressStart = { x: point.clientX, y: point.clientY };
    pressId = item.dataset.lobbyMessage;
    pressTimer = window.setTimeout(() => {
      pressTimer = null;
      if (pressId) openDeleteOption(pressId);
    }, 550);
  });
  messages?.addEventListener('contextmenu', (event) => {
    const item = event.target.closest('.lobby-message');
    if (!item || !messageCanDelete(item.dataset.lobbyMessage)) return;
    event.preventDefault();
    openDeleteOption(item.dataset.lobbyMessage);
  });

  const form = root.querySelector('[data-lobby-form]');
  const composer = form.content;
  const growComposer = () => {
    composer.style.height = 'auto';
    composer.style.height = `${composer.scrollHeight}px`;
    composer.style.overflowY = 'hidden';
  };
  composer.addEventListener('input', growComposer);
  growComposer();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '发送中…');
    try {
      const file = form.image.files[0];
      const body = { content: form.content.value.trim() };
      if (file) body.image = await fileToDataUrl(file);
      await api('/api/lobby', { method: 'POST', body });
      markLobbyReadInUi();
      await rerender();
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });

  let refreshing = false;
  timer = window.setInterval(async () => {
    if (!root.isConnected || !messages || !messages.isConnected) {
      cleanup();
      return;
    }
    if (refreshing) return;
    if (document.hidden) return;
    refreshing = true;
    try {
      const nearBottom =
        !messages || messages.scrollHeight - messages.scrollTop - messages.clientHeight < 80;
      const next = await api('/api/lobby');
      const nextMessages = Array.isArray(next.messages) ? next.messages : [];
      const signature = (list) => list.map((item) => `${item.id}:${item.content || ''}:${item.image || ''}`).join('|');
      const changed = signature(currentMessages) !== signature(nextMessages);
      currentMessages = nextMessages;
      markLobbyReadInUi();
      clearPress();
      if (messages && changed) {
        messages.innerHTML = nextMessages.length
          ? nextMessages.map(messageHtml).join('')
          : emptyBlock('大厅还没有人说话', '说第一句话吧。', '', 'lobby');
        restoreDeleteTrigger();
        if (nearBottom) scrollBottom();
      }
    } catch {
      /* 临时网络或服务器错误：保留当前大厅内容，下个轮询周期继续尝试。 */
    } finally {
      refreshing = false;
    }
  }, 5000);
}
