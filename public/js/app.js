import { api } from './api.js';
import { state, setMe, navigate, parseLocation, refreshMe, canFull, hasAnyRole, hasRole } from './store.js';
import { applyAppearance } from './appearance.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  roleBadge,
  roleBadges,
  roleLabel,
  toast,
  formatDate,
  openAnnouncementDialog,
  onboardingLockHtml,
} from './ui.js';
import { renderHome } from './views/home.js?v=20261226taupe';
import { renderLogin, renderRegister, renderForgotPassword } from './views/auth.js?v=20261224day1publish';
import { renderWork } from './views/work.js?v=20261226worknine2';
import { renderShorts } from './views/shorts.js';
import { renderStudio } from './views/studio.js?v=20261226worknine2';
import { renderReview } from './views/review.js?v=20261224day1publish';
import { renderAdmin } from './views/admin.js?v=20261226announce';
import { renderSettings } from './views/settings.js';
import { renderNotifications } from './views/notifications.js';
import { renderProfile } from './views/profile.js?v=20261226taupe';
import { renderMessages, renderConversation } from './views/messages.js?v=20261226deletefx';
import { renderTags, renderTag } from './views/tags.js?v=20261226taupe';
import { renderWishes } from './views/wishes.js';
import { renderLeaderboard } from './views/leaderboard.js';
import { renderTeaching } from './views/teaching.js';
import { renderJobs } from './views/jobs.js';
import { renderBestowals, renderBestowalDetail } from './views/bestowals.js?v=20261226deletefx';
import { renderExecutions } from './views/executions.js?v=20261226guillotinefix2';
import { renderWorship } from './views/worship.js?v=20261223worshiptouch';
import { renderOcs, renderOcDetail, renderOcEditor } from './views/ocs.js?v=20261226deletefx';
import { renderMoments, renderMomentDetail } from './views/moments.js?v=20261226worknine';
import { renderLobby } from './views/lobby.js?v=20261226deletefx';
import { renderEvents, renderEvent } from './views/events.js';
import { renderRules, renderAnnouncements, renderNotFound } from './views/static.js?v=20261224day1publish';
import { renderBanned } from './views/banned.js';
import { applyProtection } from './protection.js';

// 清理之前体验过 PWA 时留下的旧 Service Worker 和缓存；
// 只保留用于审核通知的 sw-notify.js。
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((registration) => {
        const script = (registration.active || registration.waiting || registration.installing)?.scriptURL || '';
        if (!script.endsWith('/sw-notify.js')) registration.unregister();
      });
    })
    .catch(() => {});
  if ('caches' in window) {
    caches.keys().then((keys) => keys.forEach((key) => caches.delete(key))).catch(() => {});
  }
}

function isOneDaySection(path) {
  return path === '/leaderboard';
}

function isTwoDaySection(path) {
  return path === '/messages' || path.startsWith('/messages/');
}

function isFourDaySection(path) {
  return (
    path === '/teaching' ||
    path === '/moments' ||
    path.startsWith('/moments/') ||
    path === '/events' ||
    path.startsWith('/events/') ||
    path === '/tags' ||
    path.startsWith('/tag/') ||
    path === '/ocs' ||
    path.startsWith('/ocs/')
  );
}

function sectionLocked(path) {
  if (!state.me) return true;
  if (state.me.role === 'admin' || state.me.isNpc) return false;
  if (path === '/lobby') return false;
  if (path === '/wishes' || path === '/bestowals' || path.startsWith('/bestowals/')) return false;
  if (isOneDaySection(path)) {
    if (state.onboarding && state.onboarding.pardoned) return false;
    return !state.onboarding || (state.onboarding.approved || 0) < 1;
  }
  if (isTwoDaySection(path)) {
    if (state.onboarding && state.onboarding.pardoned) return false;
    return !state.onboarding || (state.onboarding.approved || 0) < 2;
  }
  if (isFourDaySection(path)) {
    if (state.onboarding && state.onboarding.pardoned) return false;
    return !state.onboarding || (state.onboarding.approved || 0) < 4;
  }
  return Boolean(state.onboarding && !state.onboarding.canFull);
}

function navLock(path) {
  if (!sectionLocked(path)) return '';
  const day = isFourDaySection(path) ? 4 : isTwoDaySection(path) ? 2 : isOneDaySection(path) ? 1 : 7;
  return `<span class="nav-lock" title="第 ${day} 天解锁">${icon('lock')}</span>`;
}

function lobbyUnreadDot() {
  if (!state.me || !state.lobbyUnread || sectionLocked('/lobby')) return '';
  return '<span class="unread-dot lobby-unread-dot" data-lobby-unread-dot aria-label="大厅有新消息"></span>';
}

function hasReviewBoardAccess() {
  if (!state.me || state.me.status !== 'active') return false;
  return hasAnyRole(state.me, ['moderator', 'lord', 'chancellor', 'admin']);
}

function reviewPendingTotal() {
  const review = state.review || {};
  return ['checkins', 'posts', 'formal', 'moderators', 'reports', 'events', 'bestowals', 'jobs']
    .reduce((total, key) => total + (Number(review[key]) || 0), 0);
}

function reviewUnreadDot() {
  if (!hasReviewBoardAccess()) return '';
  const visible = reviewPendingTotal() > 0;
  return `<span class="unread-dot review-unread-dot" data-review-dot style="${visible ? '' : 'display:none'}" aria-label="有新的审核消息"></span>`;
}

function updateReviewDots() {
  const visible = hasReviewBoardAccess() && reviewPendingTotal() > 0;
  document.querySelectorAll('[data-review-dot]').forEach((dot) => {
    dot.style.display = visible ? '' : 'none';
  });
}

async function refreshReviewCount() {
  if (!hasReviewBoardAccess()) return;
  try {
    const data = await api('/api/review/summary');
    state.review = data.summary || null;
    updateReviewDots();
  } catch {
    /* 没有审核台权限时保持安静 */
  }
}

function navHtml() {
  const { pathname } = parseLocation();
  return `
    <a class="nav-link ${pathname === '/' ? 'is-active' : ''}" href="#/">探索</a>
    ${hasReviewBoardAccess() ? `<a class="nav-link ${pathname === '/review' ? 'is-active' : ''}" href="#/review">审核台${reviewUnreadDot()}</a>` : ''}
    <a class="nav-link ${pathname === '/events' || pathname.startsWith('/events/') ? 'is-active' : ''}" href="#/events">活动${navLock('/events')}</a>
    <a class="nav-link ${pathname === '/tags' || pathname.startsWith('/tag/') ? 'is-active' : ''}" href="#/tags">标签${navLock('/tags')}</a>
    <details class="nav-more">
      <summary class="nav-link">更多 ${icon('chevron-down')}</summary>
      <div class="dropdown nav-more__menu">
        <a class="dropdown-item" href="#/wishes">${icon('heart')}许愿与恩赐${navLock('/wishes')}</a>
        <a class="dropdown-item" href="#/teaching">${icon('book')}教学区${navLock('/teaching')}</a>
        <a class="dropdown-item" href="#/bestowals">${icon('heart')}馈赠${navLock('/bestowals')}</a>
        <a class="dropdown-item" href="#/ocs">${icon('user')}人物${navLock('/ocs')}</a>
        <a class="dropdown-item" href="#/moments">${icon('spark')}动态${navLock('/moments')}</a>
        <a class="dropdown-item" href="#/lobby" data-lobby-link>${icon('send')}聊天大厅${navLock('/lobby')}${lobbyUnreadDot()}</a>
        <a class="dropdown-item" href="#/executions">${icon('shield')}处刑台${navLock('/executions')}</a>
        <a class="dropdown-item" href="#/worship">${icon('user')}朝拜${navLock('/worship')}</a>
        <a class="dropdown-item" href="#/jobs">${icon('shield')}申请岗位${navLock('/jobs')}</a>
      </div>
    </details>`;
}

function userMenuHtml() {
  const me = state.me;
  if (!me) return '';
  return `
    <div class="menu-wrap" data-menu-root="user">
      <button class="user-chip" type="button" data-user-toggle aria-expanded="false" aria-label="账号菜单">
        ${avatarHtml(me, 'avatar--sm')}
        <span class="user-chip-name">${escapeHtml(me.nickname)}</span>
        ${icon('chevron-down')}
      </button>
      <div class="dropdown" data-panel="user" hidden>
        <div class="dropdown-head">
          <strong>${escapeHtml(me.nickname)}</strong>
    <span>${roleBadges(me)}${me.username ? ` · @${escapeHtml(me.username)}` : ''}</span>
        </div>
        <a class="dropdown-item" href="#/studio">${icon('palette')}创作中心</a>
        ${me.role === 'pending' ? `<a class="dropdown-item" href="#/studio">${icon('clock')}七日打卡</a>` : ''}
      ${hasReviewBoardAccess() ? `<a class="dropdown-item" href="#/review">${icon('shield')}审核台${reviewUnreadDot()}</a>` : ''}
        ${['lord', 'chancellor', 'admin'].includes(me.role) ? `<a class="dropdown-item" href="#/admin">${icon('settings')}管理后台</a>` : ''}
        ${me.role !== 'pending' || (state.onboarding && state.onboarding.canMessage)
          ? `<a class="dropdown-item" href="#/messages">${icon('send')}私信${state.unreadMessages ? `（${state.unreadMessages}）` : ''}</a>`
          : ''}
        ${me.role !== 'pending' || (state.onboarding && state.onboarding.canFull)
                ? `<a class="dropdown-item" href="#/u/${me.id}?tab=favorites">${icon('book')}我的收藏</a>`
          : ''}
        <a class="dropdown-item" href="#/notifications">${icon('bell')}通知${state.unread ? `（${state.unread}）` : ''}</a>
        <a class="dropdown-item" href="#/settings">${icon('user')}账号设置</a>
        ${me.isNpc ? '<button class="dropdown-item" type="button" data-stop-npc>退出 NPC 模式</button>' : ''}
        <div class="dropdown-sep"></div>
        <button class="dropdown-item dropdown-item--danger" type="button" data-logout>${icon('logout')}退出登录</button>
      </div>
    </div>`;
}

function headerTemplate() {
  const me = state.me;
  const { pathname, query } = parseLocation();
  const mobileCategory = query.get('category') || '';
  const reviewActive = pathname === '/review' || pathname === '/admin';
  return `
    <header class="site-header" id="site-header">
      <div class="container header-inner">
        <a class="brand" href="#/" aria-label="初屿首页">
          <img class="brand-mark" src="${escapeHtml((state.appearance && state.appearance.logo) || '/logo.svg')}" alt="" width="40" height="40">
          <span class="brand-text">
            <span class="brand-name">初屿</span>
            <span class="brand-en">HUIYU ART ISLAND</span>
          </span>
        </a>
        <nav class="site-nav" aria-label="主导航">${navHtml()}</nav>
        <div class="header-spacer"></div>
        <a class="hall-return-btn desktop-only ${pathname === '/' ? 'is-active' : ''}" href="#/" aria-label="返回首页">
          ${icon('arrow-left')}<span>返回首页</span>
        </a>
        <form class="header-search" data-search-form role="search">
          ${icon('search')}
          <input type="search" name="q" placeholder="搜索作品、作者、标签…" aria-label="搜索作品" value="${escapeHtml(new URLSearchParams(window.location.hash.split('?')[1] || '').get('q') || '')}">
        </form>
        <div class="header-actions">
          ${
            me
              ? `
                <button class="icon-btn mobile-only" type="button" data-mobile-toggle aria-label="打开菜单">${icon('menu')}</button>
                ${me.role !== 'pending' || (state.onboarding && state.onboarding.canMessage)
                  ? `<a class="icon-btn msg-btn" href="#/messages" aria-label="私信" title="私信">
                      ${icon('send')}
                      ${state.unreadMessages ? '<span class="unread-dot"></span>' : ''}
                    </a>`
                  : ''}
                <div class="menu-wrap" data-menu-root="bell">
                  <button class="icon-btn" type="button" data-bell-toggle aria-label="通知" aria-expanded="false">
                    ${icon('bell')}
                    ${state.unread ? '<span class="unread-dot"></span>' : ''}
                  </button>
                  <div class="dropdown bell-panel" data-panel="bell" hidden>
                    <div class="bell-head">
                      <strong>通知</strong>
                      <button type="button" data-read-all>全部已读</button>
                    </div>
                    <div class="bell-list" data-bell-list><div class="bell-empty">正在取信…</div></div>
                  </div>
                </div>
                <a class="btn btn--ghost btn--small desktop-only" href="#/studio">${me.role === 'pending' ? '继续打卡' : '发布作品'}</a>
                ${userMenuHtml()}
              `
              : `
                <button class="icon-btn mobile-only" type="button" data-mobile-toggle aria-label="打开菜单">${icon('menu')}</button>
                <a class="btn btn--quiet btn--small desktop-only" href="#/login">登录</a>
                <a class="btn btn--cinnabar btn--small" href="#/register">申请登岛</a>
              `
          }
          <div class="dropdown mobile-menu" data-panel="mobile" data-menu-root="mobile" hidden>
            <form class="mobile-search" data-search-form>
              <input class="input" type="search" name="q" placeholder="搜索作品、作者、标签…" value="${escapeHtml(new URLSearchParams(window.location.hash.split('?')[1] || '').get('q') || '')}">
            </form>
            <a class="dropdown-item" href="#/">${icon('home')}探索</a>
            ${hasReviewBoardAccess() ? `<a class="dropdown-item" href="#/review">${icon('shield')}审核台${reviewUnreadDot()}</a>` : ''}
            <a class="dropdown-item" href="#/events">${icon('spark')}活动${navLock('/events')}</a>
            <a class="dropdown-item" href="#/tags">${icon('book')}标签${navLock('/tags')}</a>
            <a class="dropdown-item" href="#/wishes">${icon('heart')}许愿与恩赐${navLock('/wishes')}</a>
            <a class="dropdown-item" href="#/teaching">${icon('book')}教学区${navLock('/teaching')}</a>
            <a class="dropdown-item" href="#/bestowals">${icon('heart')}馈赠${navLock('/bestowals')}</a>
            <a class="dropdown-item" href="#/ocs">${icon('user')}人物${navLock('/ocs')}</a>
            <a class="dropdown-item" href="#/moments">${icon('spark')}动态${navLock('/moments')}</a>
            <a class="dropdown-item" href="#/lobby" data-lobby-link>${icon('send')}聊天大厅${navLock('/lobby')}${lobbyUnreadDot()}</a>
            <a class="dropdown-item" href="#/executions">${icon('shield')}处刑台${navLock('/executions')}</a>
            <a class="dropdown-item" href="#/worship">${icon('user')}朝拜${navLock('/worship')}</a>
            <a class="dropdown-item" href="#/jobs">${icon('shield')}申请岗位${navLock('/jobs')}</a>
            <div class="dropdown-sep"></div>
            ${
              me
                ? `
                  <a class="dropdown-item" href="#/studio">${icon('palette')}创作中心</a>
                  ${['lord', 'chancellor', 'admin'].includes(me.role) ? `<a class="dropdown-item" href="#/admin">${icon('settings')}管理后台</a>` : ''}
                  ${me.role !== 'pending' || (state.onboarding && state.onboarding.canMessage)
                    ? `<a class="dropdown-item" href="#/messages">${icon('send')}私信${state.unreadMessages ? `（${state.unreadMessages}）` : ''}</a>`
                    : ''}
                  ${me.role !== 'pending' || (state.onboarding && state.onboarding.canFull)
                ? `<a class="dropdown-item" href="#/u/${me.id}?tab=favorites">${icon('book')}我的收藏</a>`
                    : ''}
                  <a class="dropdown-item" href="#/notifications">${icon('bell')}通知${state.unread ? `（${state.unread}）` : ''}</a>
                  <a class="dropdown-item" href="#/settings">${icon('user')}账号设置</a>
                  <button class="dropdown-item dropdown-item--danger" type="button" data-logout>${icon('logout')}退出登录</button>
                `
                : `
                  <a class="dropdown-item" href="#/login">${icon('user')}登录</a>
                  <a class="dropdown-item" href="#/register">${icon('spark')}申请登岛</a>
                  <a class="dropdown-item" href="#/announcements">${icon('book')}社区公告</a>
                `
            }
          </div>
        </div>
      </div>
      ${me && me.isNpc ? `<div class="npc-mode-banner">正在以 NPC「${escapeHtml(me.nickname)}」身份操作 <button type="button" data-stop-npc>退出 NPC 模式</button></div>` : ''}
    </header>
    <nav class="mobile-section-nav" aria-label="手机板块">
      <a class="${pathname === '/' ? 'is-active' : ''}" href="#/">画作</a>
      ${hasReviewBoardAccess() ? `<a class="${pathname === '/review' ? 'is-active' : ''}" href="#/review">审核台${reviewUnreadDot()}</a>` : ''}
      <a class="${pathname === '/leaderboard' ? 'is-active' : ''}" href="#/leaderboard">排行${navLock('/leaderboard')}</a>
      <a class="${pathname === '/ocs' ? 'is-active' : ''}" href="#/ocs">人物${navLock('/ocs')}</a>
      <a class="${pathname === '/wishes' ? 'is-active' : ''}" href="#/wishes">许愿${navLock('/wishes')}</a>
      <a class="${pathname === '/teaching' ? 'is-active' : ''}" href="#/teaching">教学${navLock('/teaching')}</a>
      <a class="${pathname === '/bestowals' ? 'is-active' : ''}" href="#/bestowals">馈赠${navLock('/bestowals')}</a>
    <a class="${pathname === '/moments' || pathname.startsWith('/moments/') ? 'is-active' : ''}" href="#/moments">动态${navLock('/moments')}</a>
      <a class="${pathname === '/lobby' ? 'is-active' : ''}" href="#/lobby" data-lobby-link>大厅${navLock('/lobby')}${lobbyUnreadDot()}</a>
      <a class="${pathname === '/events' ? 'is-active' : ''}" href="#/events">活动${navLock('/events')}</a>
      <a class="${pathname === '/tags' ? 'is-active' : ''}" href="#/tags">标签${navLock('/tags')}</a>
      <a class="${pathname === '/executions' ? 'is-active' : ''}" href="#/executions">处刑${navLock('/executions')}</a>
      <a class="${pathname === '/worship' ? 'is-active' : ''}" href="#/worship">朝拜${navLock('/worship')}</a>
      <a class="${pathname === '/jobs' ? 'is-active' : ''}" href="#/jobs">岗位${navLock('/jobs')}</a>
    </nav>`;
}

function footerTemplate() {
  const me = state.me;
  const { pathname } = parseLocation();
  return `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-inner">
          <div class="footer-brand">
            <a class="brand" href="#/">
              <img class="brand-mark" src="${escapeHtml((state.appearance && state.appearance.logo) || '/logo.svg')}" alt="" width="40" height="40">
              <span class="brand-text">
                <span class="brand-name">初屿</span>
                <span class="brand-en">HUIYU ART ISLAND</span>
              </span>
            </a>

          </div>
          <div class="footer-links">
            <div class="footer-col">
              <h4>岛屿</h4>
              <a href="#/">探索画廊</a>
              <a href="#/?category=fanart">同人</a>
              <a href="#/?category=oc">OC</a>
              <a href="#/?category=art">艺术</a>
            </div>
            <div class="footer-col">
              <h4>约定</h4>
              <a href="#/announcements">社区公告</a>
              <a href="#/rules">七日淬炼</a>
              <a href="#/rules">社区规则</a>
              <a href="#/wishes">许愿与恩赐</a>
              <a href="#/teaching">教学区</a>
              <a href="#/bestowals">馈赠</a>
              <a href="#/ocs">人物</a>
              <a href="#/executions">处刑台</a>
              <a href="#/worship">朝拜</a>
              <a href="#/jobs">申请岗位</a>
              <a href="#/register">申请登岛</a>
            </div>
            <div class="footer-col">
              <h4>岛民</h4>
              ${me ? `<a href="#/studio">创作中心</a>` : `<a href="#/login">登录</a>`}
    ${me && hasReviewBoardAccess() ? `<a href="#/review">审核台${reviewUnreadDot()}</a>` : ''}
              ${me && ['lord', 'chancellor', 'admin'].includes(me.role) ? `<a href="#/admin">管理后台</a>` : `<a href="#/settings">账号设置</a>`}
            </div>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© ${new Date().getFullYear()} HUIYU · 初屿</span>
          <span>入屿者，痕皆判。</span>
        </div>
      </div>
    </footer>
    <nav class="mobile-douyin-nav" aria-label="手机主导航">
      <a class="${pathname === '/' ? 'is-active' : ''}" href="#/">${icon('home')}<span>首页</span></a>
      <a class="${pathname === '/moments' || pathname.startsWith('/moments/') ? 'is-active' : ''}" href="#/moments">${icon('spark')}<span>动态</span>${navLock('/moments')}</a>
      <a class="mobile-douyin-add" href="${me ? '#/studio' : '#/login'}" aria-label="发布作品">${icon('plus')}</a>
      <a class="${pathname === '/messages' || pathname.startsWith('/messages/') ? 'is-active' : ''}" href="${me ? '#/messages' : '#/login'}">${icon('send')}<span>消息</span>${navLock('/messages')}</a>
      <a class="${pathname === '/settings' || pathname.startsWith('/u/') ? 'is-active' : ''}" href="${me ? `#/u/${me.id}` : '#/login'}">${icon('user')}<span>我的</span></a>
    </nav>`;
}

async function maybeShowAnnouncement() {
  let data;
  try {
    data = await api('/api/announcements/active');
  } catch {
    return null;
  }
  const announcement = data && data.announcement;
  if (!announcement) return null;
  const localKey = `chuyu_announcement_${announcement.id}`;
  if (!state.me) {
    try {
      if (localStorage.getItem(localKey)) return null;
    } catch {
      /* 无痕模式无法写入，本次仍然展示 */
    }
  }
  return openAnnouncementDialog({
    title: announcement.title,
    subtitle: `${announcement.author ? announcement.author.nickname : '初屿'} · ${formatDate(announcement.createdAt)}`,
    content: announcement.content,
    confirmText: '我已知晓',
    async onConfirm() {
      if (!state.me) {
        try {
          localStorage.setItem(localKey, new Date().toISOString());
        } catch {
          /* ignore */
        }
      } else {
        try {
          await api(`/api/announcements/${encodeURIComponent(announcement.id)}/dismiss`, { method: 'POST' });
        } catch {
          /* 公告可能已被撤回 */
        }
      }
    },
  });
}

function updateLobbyUnreadDots() {
  document.querySelectorAll('[data-lobby-unread-dot]').forEach((dot) => dot.remove());
  if (!state.me || !state.lobbyUnread || sectionLocked('/lobby')) return;
  document.querySelectorAll('[data-lobby-link]').forEach((link) => {
    if (link.querySelector('[data-lobby-unread-dot]')) return;
    link.insertAdjacentHTML(
      'beforeend',
      '<span class="unread-dot lobby-unread-dot" data-lobby-unread-dot aria-label="大厅有新消息"></span>',
    );
  });
}

async function refreshLobbyUnread() {
  if (!state.me) return;
  try {
    const data = await api('/api/lobby/unread');
    state.lobbyUnread = Number.isFinite(data.count) ? data.count : 0;
    updateLobbyUnreadDots();
  } catch {
    /* 未解锁大厅时不请求提示 */
  }
}

/* 屿主审核提醒：页面打开期间轮询待审核数量，有新审核时用系统通知或页面提示提醒。 */
const OWNER_REVIEW_LABELS = {
  checkins: '打卡',
  posts: '作品',
  formal: '转正申请',
  moderators: '审核员申请',
  reports: '举报',
  events: '活动申请',
  bestowals: '馈赠',
  jobs: '岗位申请',
};
let ownerReviewBaseline = null;
let ownerReviewTimer = null;
let ownerNotifyWorker = null;

function ownerNotifySupported() {
  return 'Notification' in window;
}

async function ensureOwnerNotifyWorker() {
  if (!('serviceWorker' in navigator)) return null;
  if (ownerNotifyWorker) return ownerNotifyWorker;
  try {
    ownerNotifyWorker = await navigator.serviceWorker.register('/sw-notify.js', { scope: '/' });
    return ownerNotifyWorker;
  } catch {
    ownerNotifyWorker = null;
    return null;
  }
}

async function showOwnerReviewNotification(body) {
  const title = '初屿 · 有新的审核待处理';
  const options = {
    body,
    icon: '/logo.svg',
    badge: '/logo.svg',
    tag: 'chuyu-owner-review',
    data: { url: `${window.location.origin}/#/review` },
  };
  if ('serviceWorker' in navigator) {
    try {
      const registration = await ensureOwnerNotifyWorker();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, options);
        return true;
      }
    } catch {
      /* 回退到直接 Notification */
    }
  }
  if (ownerNotifySupported() && Notification.permission === 'granted') {
    try {
      const notice = new Notification(title, options);
      notice.onclick = () => {
        window.focus();
        navigate('/review');
        notice.close();
      };
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function pollOwnerReviews() {
  if (document.hidden) return;
  if (!state.me || state.me.role !== 'admin') {
    if (ownerReviewTimer) window.clearInterval(ownerReviewTimer);
    ownerReviewTimer = null;
    return;
  }
  let data;
  try {
    data = await api('/api/review/summary');
  } catch {
    return;
  }
  const next = data.summary || {};
  const previous = ownerReviewBaseline;
  ownerReviewBaseline = { ...next };
  if (!previous) return;
  const changes = Object.keys(OWNER_REVIEW_LABELS)
    .filter((key) => Number(next[key] || 0) > Number(previous[key] || 0))
    .map((key) => `${OWNER_REVIEW_LABELS[key]} +${Number(next[key] || 0) - Number(previous[key] || 0)}`);
  if (!changes.length) return;
  const message = changes.join(' · ');
  if (navigator.vibrate) navigator.vibrate([100, 40, 100]);
  const notified =
    ownerNotifySupported() && Notification.permission === 'granted'
      ? await showOwnerReviewNotification(message)
      : false;
  if (!notified) toast(`新的审核待处理：${message}`, 'info');
}

function startOwnerReviewAlerts() {
  if (ownerReviewTimer) window.clearInterval(ownerReviewTimer);
  ownerReviewTimer = null;
  ownerReviewBaseline = null;
  if (!state.me || state.me.role !== 'admin') return;
  if ('serviceWorker' in navigator) ensureOwnerNotifyWorker();
  pollOwnerReviews();
  ownerReviewTimer = window.setInterval(pollOwnerReviews, 20000);
}

async function enableOwnerReviewAlerts() {
  if (!state.me || state.me.role !== 'admin') {
    toast('只有屿主可以开启审核通知。', 'error');
    return false;
  }
  if (!ownerNotifySupported()) {
    toast('当前 App 容器不支持系统通知，请用手机浏览器打开初屿开启。', 'error');
    return false;
  }
  let permission = Notification.permission;
  if (permission !== 'granted') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }
  if (permission !== 'granted') {
    toast('需要允许通知权限，才能收到审核提醒。', 'error');
    return false;
  }
  await ensureOwnerNotifyWorker();
  startOwnerReviewAlerts();
  toast('审核通知已开启。', 'success');
  return true;
}

function closeAllPanels(except = null) {
  document.querySelectorAll('[data-panel]').forEach((panel) => {
    if (except && panel === except) return;
    panel.hidden = true;
  });
  document.querySelectorAll('[data-user-toggle],[data-bell-toggle],[data-mobile-toggle]').forEach((button) => {
    button.setAttribute('aria-expanded', 'false');
  });
}

function bindHeader() {
  const header = document.getElementById('header');
  if (!header) return;
  header.querySelectorAll('[data-search-form]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = form.querySelector('input[name="q"]');
      const value = input ? input.value.trim() : '';
      navigate(value ? `/?q=${encodeURIComponent(value)}` : '/');
    });
  });

  header.querySelectorAll('[data-stop-npc]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api('/api/npcs/stop-acting', { method: 'POST' });
        await refreshMe();
        window.Huiyu?.refreshShell?.();
        navigate('/admin?tab=npcs');
        toast('已退出 NPC 模式。', 'success');
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const userToggle = header.querySelector('[data-user-toggle]');
  const userPanel = header.querySelector('[data-panel="user"]');
  if (userToggle && userPanel) {
    userToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      const willOpen = userPanel.hidden;
      closeAllPanels(userPanel);
      userPanel.hidden = !willOpen;
      userToggle.setAttribute('aria-expanded', String(willOpen));
    });
  }

  const mobileToggle = header.querySelector('[data-mobile-toggle]');
  const mobilePanel = header.querySelector('[data-panel="mobile"]');
  if (mobileToggle && mobilePanel) {
    mobileToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      const willOpen = mobilePanel.hidden;
      closeAllPanels(mobilePanel);
      mobilePanel.hidden = !willOpen;
      mobileToggle.setAttribute('aria-expanded', String(willOpen));
    });
  }

  const bellToggle = header.querySelector('[data-bell-toggle]');
  const bellPanel = header.querySelector('[data-panel="bell"]');
  if (bellToggle && bellPanel) {
    bellToggle.addEventListener('click', async (event) => {
      event.stopPropagation();
      const willOpen = bellPanel.hidden;
      closeAllPanels(bellPanel);
      bellPanel.hidden = !willOpen;
      bellToggle.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) loadBell();
    });
    bellPanel.querySelector('[data-read-all]').addEventListener('click', async (event) => {
      event.stopPropagation();
      await markAllRead();
      renderHeader();
    });
  }

  header.querySelectorAll('[data-logout]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      try {
        await api('/api/auth/logout', { method: 'POST' });
      } catch {
        /* 忽略退出接口异常 */
      }
      state.me = null;
      state.unread = 0;
      closeAllPanels();
      renderHeader();
      renderFooter();
      toast('已退出登录。');
      navigate('/');
    });
  });
}

async function loadBell() {
  const list = document.querySelector('[data-bell-list]');
  if (!list) return;
  try {
    const data = await api('/api/notifications');
    if (!data.notifications.length) {
      list.innerHTML = '<div class="bell-empty">还没有收到信。</div>';
      return;
    }
    list.innerHTML = data.notifications
      .slice(0, 8)
      .map(
        (item) => `
          <button class="bell-item ${item.readAt ? '' : 'is-unread'}" type="button" data-notice-link="${escapeHtml(item.link || '#/notifications')}">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.body)}</p>
            <time>${escapeHtml(item.when || '')}</time>
          </button>`,
      )
      .join('');
    list.querySelectorAll('[data-notice-link]').forEach((button) => {
      button.addEventListener('click', async () => {
        const link = button.dataset.noticeLink || '#/notifications';
        await markAllRead();
        closeAllPanels();
        navigate(link.replace(/^#/, ''));
      });
    });
    if (data.unread) {
      await markAllRead();
    }
    if (state.unread) {
      state.unread = 0;
      updateUnreadDot();
    }
  } catch (error) {
    list.innerHTML = `<div class="bell-empty">${escapeHtml(error.message)}</div>`;
  }
}

function updateUnreadDot() {
  const bell = document.querySelector('[data-bell-toggle]');
  if (!bell) return;
  const dot = bell.querySelector('.unread-dot');
  if (state.unread && !dot) {
    bell.insertAdjacentHTML('beforeend', '<span class="unread-dot"></span>');
  } else if (!state.unread && dot) {
    dot.remove();
  }
}

async function markAllRead() {
  try {
    await api('/api/notifications/read', { method: 'POST', body: {} });
    state.unread = 0;
    updateUnreadDot();
  } catch {
    /* 静默失败 */
  }
}

export function renderHeader() {
  const header = document.getElementById('header');
  if (!header) return;
  header.innerHTML = headerTemplate();
  bindHeader();
  const mobileTabs = header.querySelector('.mobile-section-nav');
  const activeTab = mobileTabs && mobileTabs.querySelector('.is-active');
  if (mobileTabs && activeTab) {
    mobileTabs.scrollLeft =
      activeTab.offsetLeft - mobileTabs.clientWidth / 2 + activeTab.offsetWidth / 2;
  }
}

function renderFooter() {
  const footer = document.getElementById('footer');
  if (!footer) return;
  footer.innerHTML = footerTemplate();
}

function setTitle(title) {
  document.title = title ? `${title} · 初屿` : '初屿 · 入屿者，痕皆判';
}

function requireLogin(next) {
  if (state.me) return true;
  navigate(`/login?next=${encodeURIComponent(next)}`);
  return false;
}

function renderError(root, error) {
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="gallery-empty">
        <div class="seal">误</div>
        <h3>这一页暂时看不了</h3>
        <p>${escapeHtml(error.message || '发生了一点小问题。')}</p>
        <div style="margin-top:18px"><button class="btn btn--ghost btn--small" type="button" data-reload>重新加载</button></div>
      </div>
    </div>`;
  const button = root.querySelector('[data-reload]');
  if (button) button.addEventListener('click', () => window.location.reload());
}

async function routeView() {
  const { pathname, query } = parseLocation();
  const root = document.getElementById('app');
  const routeKey = pathname.split('/')[1] || 'home';
  document.body.dataset.route = routeKey === 'u' ? 'profile' : routeKey;
  const mobile = window.matchMedia('(max-width: 900px)').matches;
  const immersive =
    mobile &&
    (pathname === '/moments' ||
      pathname.startsWith('/moments/') ||
      pathname === '/messages' ||
      pathname.startsWith('/messages/') ||
      pathname === '/lobby' ||
      pathname.startsWith('/work/') ||
      pathname.startsWith('/ocs') ||
      pathname.startsWith('/u/'));
  const fullscreen =
    mobile &&
    (pathname.startsWith('/messages/') ||
      pathname === '/lobby' ||
      pathname.startsWith('/work/') ||
      (pathname.startsWith('/ocs/') && pathname !== '/ocs/new'));
  document.body.classList.toggle('mobile-immersive', immersive);
  document.body.classList.toggle('mobile-fullscreen', fullscreen);
  document.body.classList.toggle('shorts-mode', pathname.startsWith('/shorts/'));
  closeAllPanels();
  renderHeader();
  renderFooter();
  root.innerHTML = '';
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (state.me && state.me.status === 'banned') {
    document.body.classList.remove('mobile-immersive', 'mobile-fullscreen', 'shorts-mode');
    document.body.dataset.route = 'banned';
    setTitle('封号申诉');
    await renderBanned(root);
    return;
  }

  if (pathname === '/') {
    setTitle('');
    await renderHome(root, query);
    return;
  }
  if (pathname === '/login') {
    setTitle('登录');
    await renderLogin(root, query);
    return;
  }
  if (pathname === '/forgot-password') {
    setTitle('找回密码');
    await renderForgotPassword(root, query);
    return;
  }
  if (pathname === '/register') {
    setTitle('申请登岛');
    await renderRegister(root, query);
    return;
  }
  if (pathname === '/studio') {
    if (!requireLogin('/studio')) return;
    setTitle('创作中心');
    await renderStudio(root);
    return;
  }
  if (pathname === '/review') {
    if (!requireLogin('/review')) return;
    if (!state.me || !hasAnyRole(state.me, ['moderator', 'lord', 'chancellor', 'admin'])) {
      root.innerHTML = `
        <div class="page container container--narrow">
          <div class="gallery-empty">
            <div class="seal">止</div>
            <h3>这里的门还关着</h3>
            <p>审核台只对审核团队开放。满足条件后，可以在创作中心申请加入。</p>
            <div style="margin-top:18px"><a class="btn btn--ghost btn--small" href="#/studio">回到创作中心</a></div>
          </div>
        </div>`;
      return;
    }
    setTitle('审核台');
    await renderReview(root, query);
    return;
  }
  if (pathname === '/admin') {
    if (!requireLogin('/admin')) return;
    if (!state.me || !['admin', 'lord', 'chancellor'].includes(state.me.role)) {
      root.innerHTML = `
        <div class="page container container--narrow">
          <div class="gallery-empty">
            <div class="seal">止</div>
            <h3>这里只对屿主、宰相和封臣开放</h3>
            <p>当前账号没有管理后台权限。</p>
            <div style="margin-top:18px"><a class="btn btn--ghost btn--small" href="#/studio">回到创作中心</a></div>
          </div>
        </div>`;
      return;
    }
    if (!canFull()) {
      root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
      return;
    }
    setTitle('管理后台');
    await renderAdmin(root, query);
    return;
  }
  if (pathname === '/settings') {
    if (!requireLogin('/settings')) return;
    setTitle('账号设置');
    await renderSettings(root, query);
    return;
  }
  if (pathname === '/notifications') {
    if (!requireLogin('/notifications')) return;
    setTitle('通知');
    await renderNotifications(root, query);
    return;
  }
  if (pathname === '/messages') {
    if (!requireLogin('/messages')) return;
    setTitle('私信');
    await renderMessages(root, query);
    return;
  }
  if (pathname.startsWith('/messages/')) {
    if (!requireLogin(pathname)) return;
    setTitle('私信');
    await renderConversation(root, decodeURIComponent(pathname.slice('/messages/'.length)), query);
    return;
  }
  if (pathname === '/wishes') {
    if (!requireLogin('/wishes')) return;
    setTitle('许愿与恩赐');
    await renderWishes(root, query);
    return;
  }
  if (pathname === '/leaderboard') {
    if (!requireLogin('/leaderboard')) return;
    setTitle('屿上排行');
    await renderLeaderboard(root, query);
    return;
  }
  if (pathname === '/teaching') {
    if (!requireLogin('/teaching')) return;
    setTitle('教学区');
    await renderTeaching(root);
    return;
  }
  if (pathname === '/jobs') {
    if (!requireLogin('/jobs')) return;
    setTitle('申请岗位');
    await renderJobs(root);
    return;
  }
  if (pathname === '/bestowals') {
    if (!requireLogin('/bestowals')) return;
    setTitle('馈赠');
    await renderBestowals(root);
    return;
  }
  if (/^\/bestowals\/[^/]+$/.test(pathname)) {
    if (!requireLogin(pathname)) return;
    setTitle('馈赠');
    await renderBestowalDetail(root, decodeURIComponent(pathname.split('/')[2]));
    return;
  }
  if (pathname === '/executions') {
    if (!requireLogin('/executions')) return;
    setTitle('处刑台');
    await renderExecutions(root);
    return;
  }
  if (pathname === '/worship') {
    if (!requireLogin('/worship')) return;
    setTitle('朝拜');
    await renderWorship(root);
    return;
  }
  if (pathname === '/ocs') {
    if (!requireLogin('/ocs')) return;
    setTitle('人物');
    await renderOcs(root, query);
    return;
  }
  if (pathname === '/ocs/new') {
    if (!requireLogin('/ocs/new')) return;
    setTitle('新建人物');
    await renderOcEditor(root, null);
    return;
  }
  if (/^\/ocs\/[^/]+\/edit$/.test(pathname)) {
    if (!requireLogin(pathname)) return;
    setTitle('修改人物');
    await renderOcEditor(root, decodeURIComponent(pathname.split('/')[2]));
    return;
  }
  if (/^\/ocs\/[^/]+$/.test(pathname)) {
    if (!requireLogin(pathname)) return;
    setTitle('人物');
    await renderOcDetail(root, decodeURIComponent(pathname.split('/')[2]));
    return;
  }
  if (pathname === '/moments') {
    if (!requireLogin('/moments')) return;
    setTitle('动态');
    await renderMoments(root, query);
    return;
  }
  if (pathname.startsWith('/moments/')) {
    if (!requireLogin(pathname)) return;
    setTitle('动态详情');
    await renderMomentDetail(root, decodeURIComponent(pathname.slice('/moments/'.length)), query);
    return;
  }
  if (pathname === '/lobby') {
    if (!requireLogin('/lobby')) return;
    setTitle('聊天大厅');
    await renderLobby(root);
    return;
  }
  if (pathname === '/tags') {
    setTitle('标签');
    await renderTags(root);
    return;
  }
  if (pathname.startsWith('/tag/')) {
    setTitle('标签');
    await renderTag(root, decodeURIComponent(pathname.slice('/tag/'.length)));
    return;
  }
  if (pathname === '/events') {
    setTitle('活动');
    await renderEvents(root);
    return;
  }
  if (pathname.startsWith('/events/')) {
    setTitle('活动');
    await renderEvent(root, decodeURIComponent(pathname.slice('/events/'.length)));
    return;
  }
  if (pathname === '/rules') {
    setTitle('七日淬炼');
    await renderRules(root, query);
    return;
  }
  if (pathname === '/announcements') {
    setTitle('社区公告');
    await renderAnnouncements(root, query);
    return;
  }
  if (pathname.startsWith('/shorts/')) {
    setTitle('短视频');
    await renderShorts(root, decodeURIComponent(pathname.slice('/shorts/'.length)));
    return;
  }
  if (pathname.startsWith('/work/')) {
    setTitle('作品');
    await renderWork(root, decodeURIComponent(pathname.slice('/work/'.length)), query);
    return;
  }
  if (pathname.startsWith('/u/')) {
    setTitle('创作者');
    await renderProfile(root, decodeURIComponent(pathname.slice('/u/'.length)), query);
    return;
  }
  setTitle('未找到');
  await renderNotFound(root);
}

async function route() {
  try {
    await routeView();
  } finally {
    applyProtection();
  }
}

async function safeRoute() {
  const root = document.getElementById('app');
  try {
    await route();
  } catch (error) {
    console.error(error);
    if (root) renderError(root, error);
  } finally {
    refreshReviewCount();
  }
}

function bindGlobal() {
  window.addEventListener('hashchange', safeRoute);
  // 点击任意头像进入用户主页；屿主头像不设置 profile 标记，保持原有行为。
  document.addEventListener(
    'click',
    (event) => {
      const avatar = event.target.closest && event.target.closest('[data-profile-user]');
      if (!avatar) return;
      event.preventDefault();
      event.stopPropagation();
      navigate(`/u/${encodeURIComponent(avatar.dataset.profileUser)}`);
    },
    true,
  );
  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-menu-root]')) closeAllPanels();
  });
  let scrollFrame = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        const header = document.getElementById('site-header');
        if (!header) return;
        const scrolled = window.scrollY > 8;
        if (header.classList.contains('is-scrolled') !== scrolled) {
          header.classList.toggle('is-scrolled', scrolled);
        }
      });
    },
    { passive: true },
  );

  // 手机下拉刷新；点击右上角刷新按钮也可以刷新。
  let pullStart = null;
  document.addEventListener(
    'touchstart',
    (event) => {
      if (!window.matchMedia('(max-width: 900px)').matches) return;
      // 聊天大厅等全屏页面有各自的内部滚动区，不能被全局下拉刷新重新加载。
      if (document.body.classList.contains('mobile-fullscreen')) return;
      if (window.location.hash.startsWith('#/lobby')) return;
      if (event.touches.length !== 1 || window.scrollY > 0) return;
      if (event.target.closest('input, textarea, select, [contenteditable="true"], .modal, .dropdown')) return;
      pullStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (event) => {
      if (!pullStart || window.scrollY > 0) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - pullStart.x;
      const dy = touch.clientY - pullStart.y;
      pullStart = null;
      if (dy < 90 || Math.abs(dx) > 60) return;
      if (event.cancelable) event.preventDefault();
      safeRoute();
    },
    { passive: false },
  );

  // 所有图片上传入口统一显示为加号，选中后显示文件名。
  document.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    const label = input.closest('.upload-plus');
    if (!label) return;
    const file = input.files && input.files[0];
    label.classList.toggle('has-file', Boolean(file));
    const name = label.querySelector('.upload-plus__name');
    if (name) name.textContent = file ? file.name : '';
    label.title = file ? file.name : label.dataset.emptyTitle || '选择图片';
    const oldPreview = label.querySelector('.upload-plus__preview');
    if (oldPreview) {
      if (oldPreview.src && oldPreview.src.startsWith('blob:')) URL.revokeObjectURL(oldPreview.src);
      oldPreview.remove();
    }
    if (file && /^(image|video)\//.test(file.type)) {
      const preview = document.createElement(file.type.startsWith('video/') ? 'video' : 'img');
      preview.className = 'upload-plus__preview';
      preview.src = URL.createObjectURL(file);
      if (preview.tagName === 'VIDEO') {
        preview.muted = true;
        preview.playsInline = true;
        preview.preload = 'metadata';
      } else {
        preview.alt = file.name;
      }
      label.appendChild(preview);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === '/') {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      const search = document.querySelector('.header-search input');
      if (search) {
        event.preventDefault();
        search.focus();
      }
    }
  });
}

async function boot() {
  const results = await Promise.allSettled([
    api('/api/site'),
    api('/api/auth/me'),
    api('/api/appearance'),
  ]);
  if (results[0].status === 'fulfilled') state.site = results[0].value;
  if (results[1].status === 'fulfilled') setMe(results[1].value);
  if (results[2].status === 'fulfilled') {
    state.appearance = results[2].value.appearance;
    applyAppearance(state.appearance);
  }
  renderHeader();
  renderFooter();
  window.Huiyu = {
    refreshShell() {
      renderHeader();
      renderFooter();
    },
    navigate,
    toast,
    clearLobbyUnread() {
      state.lobbyUnread = 0;
      updateLobbyUnreadDots();
    },
    refreshLobbyUnread,
    startOwnerReviewAlerts,
    enableOwnerReviewAlerts,
    ownerAlertsEnabled() {
      return ownerNotifySupported() && Notification.permission === 'granted';
    },
  };
  bindGlobal();
  safeRoute();
  startOwnerReviewAlerts();
  refreshLobbyUnread();
  refreshReviewCount();
  window.setInterval(() => {
    if (!document.hidden) refreshLobbyUnread();
  }, 15000);
  window.setInterval(() => {
    if (!document.hidden) refreshReviewCount();
  }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    refreshLobbyUnread();
    refreshReviewCount();
    pollOwnerReviews();
  });
  window.setTimeout(maybeShowAnnouncement, 700);
}

boot();
