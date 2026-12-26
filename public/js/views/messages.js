import { api } from '../api.js';
import { state, navigate, refreshMe } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  loadingBlock,
  emptyBlock,
  formatDate,
  relativeTime,
  toast,
  setBusy,
  confirmDialog,
  onboardingLockHtml,
  lightbox,
  fileToDataUrl,
  fileToRawDataUrl,
} from '../ui.js';
import { openReportModal } from '../report.js';

function targetKindName(target) {
  if (!target) return '内容';
  if (target.kind === 'oc') return '人物';
  if (target.kind === 'bestowal') return '馈赠';
  if (target.kind === 'moment') return '动态';
  if (target.kind === 'teaching') return '习作';
  return '作品';
}

function interactionItemHtml(item) {
  const target = item.target || {};
  const actors = item.actors && item.actors.length ? item.actors : item.actor ? [item.actor] : [];
  const names = actors.map((actor) => escapeHtml(actor.nickname)).join('、');
  const count = item.actorCount || actors.length || 1;
  const more = count > actors.length ? ` 等 ${count} 人` : '';
  const kindName = targetKindName(target);
  let action = '';
  if (item.kind === 'post_likes') action = `${names}${more} 赞了你的${kindName}`;
  else if (item.kind === 'moment_likes') action = `${names}${more} 赞了你的动态`;
  else if (item.kind === 'comment_likes') action = `${names}${more} 赞了你的评论`;
  else if (item.kind === 'comment') action = `<strong>${escapeHtml(item.actor ? item.actor.nickname : '岛民')}</strong> 评论了你的${kindName}`;
  else if (item.kind === 'moment_comment') action = `<strong>${escapeHtml(item.actor ? item.actor.nickname : '岛民')}</strong> 评论了你的动态`;
  else if (item.kind === 'teaching_comment') action = `<strong>${escapeHtml(item.actor ? item.actor.nickname : '岛民')}</strong> 评价了你的习作`;
  else if (item.kind === 'reply') action = `<strong>${escapeHtml(item.actor ? item.actor.nickname : '岛民')}</strong> 回复了你的评论`;
  else action = `${names || '有岛民'} 和你互动了`;
  return `
    <a class="interaction-item" href="${escapeHtml(item.link || target.link || '#/')}">
      <span class="interaction-avatars">
        ${actors.slice(0, 3).map((actor) => avatarHtml(actor, 'avatar--sm')).join('')}
      </span>
      <span class="interaction-main">
        <span class="interaction-text">${action}</span>
        ${item.text ? `<p class="interaction-snippet">${escapeHtml(item.text)}</p>` : ''}
        <span class="interaction-target">
          ${target.image ? `<img src="${escapeHtml(target.image)}" alt="" loading="lazy">` : '<span class="interaction-target__empty">' + icon('palette') + '</span>'}
          <span class="interaction-target__title">${escapeHtml(target.title || '查看内容')}</span>
          ${Number.isFinite(target.likeCount) ? `<span class="interaction-likes">${icon('heart')} 共获赞 ${target.likeCount}</span>` : ''}
        </span>
        <time>${relativeTime(item.createdAt)}</time>
      </span>
    </a>`;
}

export async function renderMessages(root, query = new URLSearchParams()) {
  const tab = query.get('tab') === 'interactions' ? 'interactions' : 'messages';
  root.innerHTML = `<div class="page container">${loadingBlock('正在取信…')}</div>`;
  let data;
  try {
    data = tab === 'interactions' ? await api('/api/interactions') : await api('/api/messages/threads');
  } catch (error) {
    if (error.code === 'onboarding_message' || error.code === 'onboarding_full') {
      root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
      return;
    }
    root.innerHTML = `<div class="page container">${emptyBlock('信箱打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container container--narrow messages-page">
      <div class="messages-heading">
        <div>
          <span class="eyebrow">Private letters</span>
          <h1>消息</h1>
        </div>
        <div class="messages-heading__actions">
          <button class="icon-btn" type="button" data-messages-refresh aria-label="刷新私信">${icon('refresh')}</button>
          <a class="icon-btn" href="#/settings" aria-label="私信设置">${icon('settings')}</a>
        </div>
      </div>
      <div class="wish-tabs message-tabs">
        <a class="${tab === 'messages' ? 'is-active' : ''}" href="#/messages">普通消息</a>
        <a class="${tab === 'interactions' ? 'is-active' : ''}" href="#/messages?tab=interactions">互动消息</a>
      </div>
      ${
        tab === 'messages'
          ? `<label class="messages-search">
              ${icon('search')}
              <input class="input" type="search" placeholder="搜索名字或消息" data-thread-search>
            </label>
            ${
              data.threads.length
                ? `<div class="thread-list" data-thread-list>
                    ${data.threads
                      .map(
                        (thread) => `
                          <a class="thread-item" href="#/messages/${escapeHtml(thread.user.id)}" data-thread-row="${escapeHtml(`${thread.user.nickname} ${thread.lastMessage}`)}">
                            ${avatarHtml(thread.user, 'avatar--sm')}
                            <div class="thread-main">
                              <div class="thread-top">
                                <strong>${escapeHtml(thread.user.nickname)}</strong>
                                <time>${relativeTime(thread.lastAt)}</time>
                              </div>
                              <p>${escapeHtml(thread.lastMessage)}</p>
                            </div>
                            ${thread.unread ? `<span class="thread-unread">${thread.unread}</span>` : ''}
                          </a>`,
                      )
                      .join('')}
                  </div>`
                : emptyBlock('信箱里还没有信', '在创作者页或作品页点「私信」开始一段对话。', '<a class="btn btn--ghost btn--small" href="#/">去逛画廊</a>')
            }`
          : (data.items && data.items.length
              ? `<div class="interaction-list">${data.items.map(interactionItemHtml).join('')}</div>`
              : emptyBlock('还没有互动消息', '有人点赞或评论你的作品、视频或评论时，会出现在这里。', '<a class="btn btn--ghost btn--small" href="#/">去逛画廊</a>'))
      }
    </div>`;
  root.querySelector('[data-messages-refresh]')?.addEventListener('click', () => renderMessages(root, query));
  const search = root.querySelector('[data-thread-search]');
  search?.addEventListener('input', () => {
    const value = search.value.trim().toLowerCase();
    root.querySelectorAll('[data-thread-row]').forEach((row) => {
      row.hidden = Boolean(value) && !row.dataset.threadRow.toLowerCase().includes(value);
    });
  });
}

export async function renderConversation(root, userId, query = new URLSearchParams()) {
  root.innerHTML = `<div class="page container">${loadingBlock('正在展开信件…')}</div>`;
  let data;
  try {
    data = await api(`/api/messages/${encodeURIComponent(userId)}`);
  } catch (error) {
    if (error.code === 'onboarding_message' || error.code === 'onboarding_full') {
      root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
      return;
    }
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock('这段对话打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const other = data.other;
  let worshipMode = query.get('worship') === '1' && other.role === 'admin';
  let worshipInfo = null;
  if (worshipMode && !data.canSend) {
    try {
      const info = await api('/api/worship');
      if (info.owner && info.owner.id === other.id) worshipInfo = info;
      else worshipMode = false;
    } catch {
      worshipMode = false;
    }
    if (!root.isConnected) return;
  }
  const useWorshipSend = Boolean(worshipMode && !data.canSend && worshipInfo);
  const canCompose = Boolean(data.canSend || (useWorshipSend && worshipInfo.canMessage && !data.blocked));
  refreshMe().then(() => window.Huiyu?.refreshShell?.());
  let lastDay = '';
  let lastFrom = '';
  let lastTimestamp = 0;
  const messagesHtml = data.messages.length
    ? data.messages
        .map((message) => {
          const day = new Date(message.createdAt).toLocaleDateString('zh-CN', {
            month: 'numeric',
            day: 'numeric',
          });
          const dayDivider =
            day !== lastDay
              ? `<div class="message-day"><span>${escapeHtml(day)}</span></div>`
              : '';
          const grouped = message.fromId === lastFrom;
          const timestamp = new Date(message.createdAt).getTime();
          const showMessageTime = !lastTimestamp || timestamp - lastTimestamp >= 5 * 60 * 1000;
          const timeLabel = new Date(message.createdAt).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          lastDay = day;
          lastFrom = message.fromId;
          lastTimestamp = timestamp;
          const mediaHtml = message.video
            ? `<video class="message-media message-media--video" src="${escapeHtml(message.video)}" controls playsinline preload="metadata"></video>`
            : message.image
              ? `<img class="message-media message-media--image" src="${escapeHtml(message.image)}" alt="私信图片" loading="lazy" data-message-lightbox="${escapeHtml(message.image)}">`
              : '';
          const messageText = message.content
            ? `<div class="message-bubble__text">${escapeHtml(message.content)}</div>`
            : '';
          return `${dayDivider}
            ${showMessageTime ? `<div class="message-time-divider"><span>${escapeHtml(timeLabel)}</span></div>` : ''}
            <div class="message-row ${message.mine ? 'is-mine' : ''} ${grouped ? 'is-grouped' : ''}" data-message-id="${escapeHtml(message.id)}" data-message-mine="${message.mine ? '1' : '0'}" data-message-recalled="${message.recalled ? '1' : '0'}" data-message-time="${escapeHtml(message.createdAt)}">
              ${avatarHtml(message.mine ? state.me : other, 'avatar--xs')}
              <div class="message-bubble-wrap">
                <div class="message-bubble ${message.recalled ? 'message-bubble--recalled' : ''} ${message.image || message.video ? 'message-bubble--media' : ''}">${message.recalled ? '消息已撤回' : `${mediaHtml}${messageText}`}</div>
                ${message.mine && !message.recalled ? `<div class="message-meta"><span>${message.readAt ? '已读' : '已送达'}</span></div>` : ''}
              </div>
            </div>`;
        })
        .join('')
    : emptyBlock('还没有消息', '写一句问候吧。', '', 'messages');
  root.innerHTML = `
    <div class="page container container--narrow conversation-page">
      <header class="conversation-bar">
        <a class="conversation-back" href="${worshipMode ? '#/worship' : '#/messages'}" aria-label="${worshipMode ? '返回朝拜' : '回到消息'}" title="${worshipMode ? '返回朝拜' : '回到消息'}">${icon('arrow-left')}</a>
        ${avatarHtml(other, 'avatar--sm')}
        <a class="conversation-person" href="#/u/${escapeHtml(other.id)}">
          <strong>${escapeHtml(other.nickname)}</strong>
          <span>${other.username ? `@${escapeHtml(other.username)}` : '岛民'}</span>
        </a>
        <div class="conversation-bar__actions">
          ${
            state.me && state.me.role === 'admin' && other.role !== 'admin'
              ? `<button class="icon-btn chat-unlock-btn ${data.adminChatUnlocked ? 'is-unlocked' : 'is-locked'}" type="button" data-toggle-admin-chat aria-label="${data.adminChatUnlocked ? '恢复与该用户的私信限制' : '解除与该用户的私信限制'}" title="${data.adminChatUnlocked ? '已解除聊天限制（点击恢复）' : '聊天有限制（点击解除）'}">${icon(data.adminChatUnlocked ? 'lock-open' : 'lock')}</button>`
              : ''
          }
          <button class="icon-btn" type="button" data-conversation-refresh aria-label="刷新对话">${icon('refresh')}</button>
          <button class="icon-btn delete-fx" type="button" data-delete-conversation aria-label="删除全部消息" title="删除全部消息">${icon('trash')}</button>
          <button class="icon-btn" type="button" data-report-user aria-label="举报">${icon('alert')}</button>
        </div>
      </header>
      ${
        data.messages.length
          ? ''
          : `<div class="conversation-intro">
              ${avatarHtml(other, 'avatar--lg')}
              <h2>${escapeHtml(other.nickname)}</h2>
              <p>${escapeHtml(other.bio || '这位岛民还没有写简介。')}</p>
            </div>`
      }
      ${
        data.blocked
          ? `<div class="status-banner status-banner--rejected">${icon('shield')}<div><strong>你们之间存在拉黑关系</strong><span class="muted">私信已关闭。需要恢复交流时，请到对方主页解除拉黑。</span></div></div>`
          : useWorshipSend
            ? worshipInfo.canMessage
              ? `<div class="status-banner">${icon('shield')}<div><strong>正在朝拜屿主</strong><span class="muted">今天还可以递 ${Math.max(0, 3 - (worshipInfo.usedCount || 0))} 次话。发送内容会进入与屿主的私信。<a href="#/worship">返回朝拜</a></span></div></div>`
              : `<div class="status-banner status-banner--rejected">${icon('shield')}<div><strong>今天已经递满 3 次话</strong><span class="muted">明天再来，或先 <a href="#/worship">返回朝拜</a> 查看。</span></div></div>`
            : worshipMode && data.canSend
              ? `<div class="status-banner">${icon('shield')}<div><strong>正在与屿主对话</strong><span class="muted"><a href="#/worship">返回朝拜</a></span></div></div>`
          : !data.canSend
            ? other.role === 'admin' && !['lord', 'chancellor', 'admin'].includes(state.me && state.me.role)
              ? `<div class="status-banner">${icon('shield')}<div><strong>不能直接私信屿主</strong><span class="muted">普通岛民只能通过 <a href="#/worship">朝拜</a> 向屿主递话。</span></div></div>`
              : `<div class="status-banner">${icon('shield')}<div><strong>对方暂时不接收私信</strong><span class="muted">你仍可以查看之前的对话，但无法继续发送。</span></div></div>`
            : ''
      }
      <div class="message-list" data-conversation-messages>
        ${messagesHtml}
      </div>
      ${
        canCompose
          ? `<form class="message-form conversation-composer" data-message-form>
              <label class="composer-attach" title="发送图片" aria-label="发送图片">${icon('image')}<input type="file" name="image" accept="image/jpeg,image/png,image/webp" hidden></label>
              <label class="composer-attach" title="发送视频" aria-label="发送视频">${icon('video')}<input type="file" name="video" accept="video/mp4,video/webm" hidden></label>
              <textarea class="textarea" name="content" maxlength="1000" rows="1" placeholder="${useWorshipSend ? '写下想对屿主说的话…' : '写消息…'}"></textarea>
              <button class="composer-send" type="submit" aria-label="发送">${icon('send')}</button>
              <div class="composer-attachment" data-composer-attachment hidden></div>
              <div class="form-error" hidden></div>
            </form>`
          : ''
      }
    </div>`;

  root.querySelector('[data-conversation-refresh]')?.addEventListener('click', () => renderConversation(root, other.id, new URLSearchParams(worshipMode ? 'worship=1' : '')));
  root.querySelectorAll('[data-message-lightbox]').forEach((node) => {
    node.addEventListener('click', () => lightbox(node.dataset.messageLightbox, '私信图片'));
  });
  const chatUnlock = root.querySelector('[data-toggle-admin-chat]');
  if (chatUnlock) {
    chatUnlock.addEventListener('click', async () => {
      chatUnlock.disabled = true;
      try {
        const result = await api(`/api/admin/users/${encodeURIComponent(other.id)}/chat-unlock`, { method: 'POST', body: {} });
        toast(result.message || (result.unlocked ? '已解除聊天限制。' : '已恢复聊天限制。'), 'success');
        await renderConversation(root, other.id, new URLSearchParams(worshipMode ? 'worship=1' : ''));
      } catch (error) {
        toast(error.message, 'error');
        chatUnlock.disabled = false;
      }
    });
  }
  const report = root.querySelector('[data-report-user]');
  if (report) report.addEventListener('click', () => openReportModal({ type: 'user', id: other.id, title: other.nickname }));

  let closeMessagePopover = null;
  const openMessageActionMenu = (row) => {
    const id = row.dataset.messageId;
    const isMine = row.dataset.messageMine === '1';
    const recalled = row.dataset.messageRecalled === '1';
    const sentAt = Date.parse(row.dataset.messageTime || '');
    const canRecall =
      isMine &&
      !recalled &&
      Number.isFinite(sentAt) &&
      Date.now() - sentAt >= 0 &&
      Date.now() - sentAt <= 5 * 60 * 1000;
    closeMessagePopover?.();
    const popover = document.createElement('div');
    popover.className = 'message-action-popover';
    popover.setAttribute('role', 'menu');
    popover.innerHTML = `
      ${canRecall ? `<button type="button" role="menuitem" data-message-action="recall">${icon('refresh')}<span>撤回</span></button>` : ''}
      <button type="button" role="menuitem" data-message-action="delete">${icon('trash')}<span>删除</span></button>`;
    document.body.appendChild(popover);
    const bubble = row.querySelector('.message-bubble');
    const rect = (bubble || row).getBoundingClientRect();
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    let left = isMine ? rect.right - width : rect.left;
    left = Math.min(Math.max(8, left), window.innerWidth - width - 8);
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = rect.top - height - 6;
    top = Math.max(8, top);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    const close = () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
      popover.remove();
      if (closeMessagePopover === close) closeMessagePopover = null;
    };
    const outside = (event) => {
      if (!popover.contains(event.target)) close();
    };
    const onKey = (event) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    closeMessagePopover = close;
    popover.querySelector('[data-message-action="recall"]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await api(`/api/messages/${encodeURIComponent(id)}/recall`, { method: 'POST', body: {} });
        close();
        toast('消息已撤回。');
        await renderConversation(root, other.id, new URLSearchParams(worshipMode ? 'worship=1' : ''));
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
    popover.querySelector('[data-message-action="delete"]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await api(`/api/messages/${encodeURIComponent(id)}`, { method: 'DELETE' });
        close();
        toast('这条消息已从你这边删除。');
        await renderConversation(root, other.id, new URLSearchParams(worshipMode ? 'worship=1' : ''));
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  };

  root.querySelectorAll('.message-row[data-message-id]').forEach((row) => {
    let timer = null;
    let startX = 0;
    let startY = 0;
    let opened = false;
    const clear = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const open = () => {
      if (opened) return;
      opened = true;
      openMessageActionMenu(row);
    };
    row.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      startX = event.clientX;
      startY = event.clientY;
      opened = false;
      clear();
      timer = setTimeout(() => {
        timer = null;
        open();
      }, 550);
    });
    row.addEventListener('pointermove', (event) => {
      if (!timer) return;
      if (Math.abs(event.clientX - startX) > 10 || Math.abs(event.clientY - startY) > 10) clear();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => row.addEventListener(type, clear));
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      clear();
      open();
    });
  });

  root.querySelector('[data-delete-conversation]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '删除全部消息？',
      message: '会删除你这边的全部私信。对方如果没有删除，对方仍然可以看到这些消息。',
      confirmText: '删除全部',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/messages/thread/${encodeURIComponent(other.id)}`, { method: 'DELETE' });
      toast('已删除你这边的全部消息。');
      refreshMe().then(() => window.Huiyu?.refreshShell?.());
      await renderConversation(root, other.id, new URLSearchParams(worshipMode ? 'worship=1' : ''));
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  const list = root.querySelector('[data-conversation-messages]');
  if (list) list.scrollTop = list.scrollHeight;

  const form = root.querySelector('[data-message-form]');
  if (form) {
    const imageInput = form.querySelector('input[name="image"]');
    const videoInput = form.querySelector('input[name="video"]');
    const attachment = form.querySelector('[data-composer-attachment]');
    const updateAttachment = () => {
      const file = imageInput.files?.[0] || videoInput.files?.[0];
      attachment.hidden = !file;
      if (!file) {
        attachment.innerHTML = '';
        return;
      }
      attachment.innerHTML = `<span class="composer-attachment__icon">${icon(file.type.startsWith('video/') ? 'video' : 'image')}</span><span class="composer-attachment__name">${escapeHtml(file.name)}</span><button type="button" data-clear-attachment aria-label="移除附件" title="移除附件">${icon('close')}</button>`;
    };
    imageInput.addEventListener('change', () => {
      if (imageInput.files?.[0]) videoInput.value = '';
      updateAttachment();
    });
    videoInput.addEventListener('change', () => {
      if (videoInput.files?.[0]) imageInput.value = '';
      updateAttachment();
    });
    attachment.addEventListener('click', (event) => {
      if (!event.target.closest('[data-clear-attachment]')) return;
      imageInput.value = '';
      videoInput.value = '';
      updateAttachment();
    });
    const growMessageInput = () => {
      form.content.style.height = 'auto';
      form.content.style.height = `${form.content.scrollHeight}px`;
    };
    form.content.addEventListener('input', growMessageInput);
    growMessageInput();
    form.content.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const content = form.content.value.trim();
      const imageFile = imageInput.files?.[0] || null;
      const videoFile = videoInput.files?.[0] || null;
      if (!content && !imageFile && !videoFile) return;
      const errorBox = form.querySelector('.form-error');
      errorBox.hidden = true;
      if (videoFile && videoFile.size > 50 * 1024 * 1024) {
        errorBox.textContent = '视频不能超过 50MB。';
        errorBox.hidden = false;
        return;
      }
      const button = form.querySelector('button[type="submit"]');
      setBusy(button, true, '发送中…');
      try {
        const body = useWorshipSend ? { content } : { toUserId: other.id, content };
        if (imageFile) body.image = await fileToDataUrl(imageFile);
        if (videoFile) body.video = await fileToRawDataUrl(videoFile);
        await api(useWorshipSend ? '/api/worship/message' : '/api/messages', { method: 'POST', body });
        await renderConversation(root, other.id, new URLSearchParams(worshipMode ? 'worship=1' : ''));
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
        setBusy(button, false);
      }
    });
  }
}
