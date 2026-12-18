import { api } from '../api.js';
import { state, navigate } from '../store.js';
import { icon, escapeHtml, loadingBlock, emptyBlock, formatDate } from '../ui.js';

export async function renderNotifications(root) {
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在取信…')}</div>`;
  let data;
  try {
    data = await api('/api/notifications');
  } catch (error) {
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock('信箱打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;

  if (data.unread) {
    api('/api/notifications/read', { method: 'POST', body: {} }).then(() => {
      state.unread = 0;
      window.Huiyu?.refreshShell?.();
    }).catch(() => {});
  }

  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head">
        <div>
          <span class="eyebrow">Letters</span>
          <h1>通知</h1>
          <p>审核结果、转正消息和岛屿上的重要提醒。</p>
        </div>
        <div class="page-head__side">
          ${state.me && state.me.role === 'admin' ? `<button class="btn btn--ghost btn--small" type="button" data-owner-review-alerts>${typeof Notification !== 'undefined' && Notification.permission === 'granted' ? '审核通知已开启' : '开启审核通知'}</button>` : ''}
          <button class="btn btn--ghost btn--small" type="button" data-read-all>全部标为已读</button>
        </div>
      </div>
      ${state.me && state.me.role === 'admin' ? '<p class="faint" style="font-size:10.5px;margin:-8px 0 16px">开启后，有新的打卡、作品、馈赠等待审核时，会在手机通知栏提醒你。需允许浏览器通知权限。</p>' : ''}
      ${
        data.notifications.length
          ? `<div class="notice-list">
              ${data.notifications
                .map(
                  (item) => `
                    <div class="notice-item ${item.readAt ? '' : 'is-unread'}">
                      <span class="notice-dot"></span>
                      <div class="notice-main">
                        <strong>${escapeHtml(item.title)}</strong>
                        <p>${escapeHtml(item.body)}</p>
                        <time>${escapeHtml(item.when || formatDate(item.createdAt, true))}</time>
                      </div>
                      ${item.link ? `<button class="btn btn--quiet btn--small" type="button" data-link="${escapeHtml(item.link)}">查看 ${icon('arrow-right')}</button>` : ''}
                    </div>`,
                )
                .join('')}
            </div>`
          : emptyBlock('信箱是空的', '完成打卡、发布作品或收到审核结果时，信会送到这里。')
      }
    </div>`;

  root.querySelectorAll('[data-link]').forEach((button) => {
    button.addEventListener('click', () => {
      const link = button.dataset.link || '#/';
      navigate(link.replace(/^#/, ''));
    });
  });
  const ownerAlerts = root.querySelector('[data-owner-review-alerts]');
  if (ownerAlerts) {
    ownerAlerts.addEventListener('click', async () => {
      ownerAlerts.disabled = true;
      const ok = await window.Huiyu?.enableOwnerReviewAlerts?.();
      ownerAlerts.disabled = false;
      if (ok) ownerAlerts.textContent = '审核通知已开启';
    });
  }
  const readAll = root.querySelector('[data-read-all]');
  if (readAll) {
    readAll.addEventListener('click', async () => {
      await api('/api/notifications/read', { method: 'POST', body: {} });
      state.unread = 0;
      window.Huiyu?.refreshShell?.();
      await renderNotifications(root);
    });
  }
}
