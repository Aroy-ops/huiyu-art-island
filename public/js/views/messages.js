import { api } from '../api.js';
import { state, navigate, refreshMe, canFull } from '../store.js';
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
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在取信…')}</div>`;
  let data;
  try {
    data = await api('/api/messages/threads');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('信箱打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head">
        <div>
          <span class="eyebrow">Private letters</span>
          <h1>私信</h1>
          <p>只和愿意交流的人说话。受到骚扰时可以拉黑或关闭私信。</p>
        </div>
        <div class="page-head__side"><button class="icon-btn" type="button" data-messages-refresh aria-label="刷新私信">${icon('refresh')}</button><a class="link-btn" href="#/settings">防骚扰设置</a></div>
      </div>
      ${
        data.threads.length
          ? `<div class="thread-list">
              ${data.threads
                .map(
                  (thread) => `
                    <a class="thread-item" href="#/messages/${escapeHtml(thread.user.id)}">
                      ${avatarHtml(thread.user)}
                      <div class="thread-main">
                        <div class="thread-top">
                          <strong>${escapeHtml(thread.user.nickname)}</strong>
                          ${thread.user.username ? `<span class="thread-handle">@${escapeHtml(thread.user.username)}</span>` : ''}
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
}

export async function renderConversation(root, userId) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在展开信件…')}</div>`;
  let data;
  try {
    data = await api(`/api/messages/${encodeURIComponent(userId)}`);
  } catch (error) {
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock('这段对话打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const other = data.other;
  refreshMe().then(() => window.Huiyu?.refreshShell?.());
  root.innerHTML = `
    <div class="page container container--narrow">
      <a class="back-link" href="#/messages">${icon('arrow-left')}回到私信</a>
      <div class="conversation-head">
        ${avatarHtml(other)}
        <div>
          <h1>${escapeHtml(other.nickname)}</h1>
          <p class="conversation-handle">@${escapeHtml(other.username || '')}</p>
          <p>${escapeHtml(other.bio || '这位岛民还没有写简介。')}</p>
        </div>
        <div class="conversation-head__actions">
          <a class="link-btn" href="#/u/${escapeHtml(other.id)}">创作者页</a>
          <button class="icon-btn" type="button" data-conversation-refresh aria-label="刷新对话">${icon('refresh')}</button>
          <button class="link-btn" type="button" data-report-user>举报</button>
        </div>
      </div>
      ${
        data.blocked
          ? `<div class="status-banner status-banner--rejected">${icon('shield')}<div><strong>你们之间存在拉黑关系</strong><span class="muted">私信已关闭。需要恢复交流时，请到对方主页解除拉黑。</span></div></div>`
          : !data.canSend
            ? other.role === 'admin' && !['lord', 'chancellor', 'admin'].includes(state.me && state.me.role)
              ? `<div class="status-banner">${icon('shield')}<div><strong>不能直接私信屿主</strong><span class="muted">普通岛民只能通过 <a href="#/worship">朝拜</a> 向屿主递话。</span></div></div>`
              : `<div class="status-banner">${icon('shield')}<div><strong>对方暂时不接收私信</strong><span class="muted">你仍可以查看之前的对话，但无法继续发送。</span></div></div>`
            : ''
      }
      <div class="message-list">
        ${
          data.messages.length
            ? data.messages
                .map(
                  (message) => `
                    <div class="message-row ${message.mine ? 'is-mine' : ''}">
                      <div class="message-bubble">${escapeHtml(message.content)}</div>
                      <time>${formatDate(message.createdAt, true)}</time>
                    </div>`,
                )
                .join('')
            : '<p class="comment-empty">还没有消息。写一句问候吧。</p>'
        }
      </div>
      ${
        data.canSend
          ? `<form class="message-form" data-message-form>
              <textarea class="textarea" name="content" maxlength="1000" placeholder="写一封简短的信…" required></textarea>
              <button class="btn btn--cinnabar" type="submit">发送</button>
              <div class="form-error" hidden></div>
            </form>`
          : ''
      }
    </div>`;

  root.querySelector('[data-conversation-refresh]')?.addEventListener('click', () => renderConversation(root, other.id));
  const report = root.querySelector('[data-report-user]');
  if (report) report.addEventListener('click', () => openReportModal({ type: 'user', id: other.id, title: other.nickname }));

  const form = root.querySelector('[data-message-form]');
  if (form) {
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
