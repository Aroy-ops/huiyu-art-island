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
  onboardingLockHtml,
} from '../ui.js';
import { openReportModal } from '../report.js';

export async function renderMessages(root) {
  root.innerHTML = `<div class="page container">${loadingBlock('正在取信…')}</div>`;
  let data;
  try {
    data = await api('/api/messages/threads');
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
      <label class="messages-search">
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
      }
    </div>`;
  root.querySelector('[data-messages-refresh]')?.addEventListener('click', () => renderMessages(root));
  const search = root.querySelector('[data-thread-search]');
  search?.addEventListener('input', () => {
    const value = search.value.trim().toLowerCase();
    root.querySelectorAll('[data-thread-row]').forEach((row) => {
      row.hidden = Boolean(value) && !row.dataset.threadRow.toLowerCase().includes(value);
    });
  });
}

export async function renderConversation(root, userId) {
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
  refreshMe().then(() => window.Huiyu?.refreshShell?.());
  let lastDay = '';
  let lastFrom = '';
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
          lastDay = day;
          lastFrom = message.fromId;
          return `${dayDivider}
            <div class="message-row ${message.mine ? 'is-mine' : ''} ${grouped ? 'is-grouped' : ''}">
              ${message.mine ? '' : avatarHtml(other, 'avatar--xs')}
              <div class="message-bubble-wrap">
                <div class="message-bubble">${escapeHtml(message.content)}</div>
                <div class="message-meta">
                  <time>${formatDate(message.createdAt, true)}</time>
                  ${message.mine ? `<span>${message.readAt ? '已读' : '已送达'}</span>` : ''}
                </div>
              </div>
            </div>`;
        })
        .join('')
    : emptyBlock('还没有消息', '写一句问候吧。', '', 'messages');
  root.innerHTML = `
    <div class="page container container--narrow conversation-page">
      <header class="conversation-bar">
        <a class="conversation-back" href="#/messages" aria-label="回到消息">${icon('arrow-left')}</a>
        ${avatarHtml(other, 'avatar--sm')}
        <a class="conversation-person" href="#/u/${escapeHtml(other.id)}">
          <strong>${escapeHtml(other.nickname)}</strong>
          <span>@${escapeHtml(other.username || '岛民')}</span>
        </a>
        <div class="conversation-bar__actions">
          <button class="icon-btn" type="button" data-conversation-refresh aria-label="刷新对话">${icon('refresh')}</button>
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
        data.canSend
          ? `<form class="message-form conversation-composer" data-message-form>
              <textarea class="textarea" name="content" maxlength="1000" rows="1" placeholder="写消息…" required></textarea>
              <button class="composer-send" type="submit" aria-label="发送">${icon('send')}</button>
              <div class="form-error" hidden></div>
            </form>`
          : ''
      }
    </div>`;

  root.querySelector('[data-conversation-refresh]')?.addEventListener('click', () => renderConversation(root, other.id));
  const report = root.querySelector('[data-report-user]');
  if (report) report.addEventListener('click', () => openReportModal({ type: 'user', id: other.id, title: other.nickname }));
  const list = root.querySelector('[data-conversation-messages]');
  if (list) list.scrollTop = list.scrollHeight;

  const form = root.querySelector('[data-message-form]');
  if (form) {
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
      if (!content) return;
      const button = form.querySelector('button[type="submit"]');
      setBusy(button, true, '发送中…');
      try {
        await api('/api/messages', { method: 'POST', body: { toUserId: other.id, content } });
        await renderConversation(root, other.id);
      } catch (error) {
        const box = form.querySelector('.form-error');
        box.textContent = error.message;
        box.hidden = false;
        setBusy(button, false);
      }
    });
  }
}
