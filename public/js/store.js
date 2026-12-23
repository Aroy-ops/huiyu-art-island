import { api } from './api.js';

export const state = {
  me: null,
  site: null,
  unread: 0,
  unreadMessages: 0,
  lobbyUnread: 0,
  onboarding: null,
  banInfo: null,
  review: null,
};

export function setMe(payload) {
  state.me = payload.user || null;
  state.onboarding = payload.onboarding || null;
  state.banInfo = payload.banInfo || null;
  state.review = payload.review || null;
  state.unread = Number.isFinite(payload.unread) ? payload.unread : state.unread;
  state.unreadMessages = Number.isFinite(payload.unreadMessages)
    ? payload.unreadMessages
    : state.unreadMessages;
  state.lobbyUnread = Number.isFinite(payload.lobbyUnread)
    ? payload.lobbyUnread
    : state.lobbyUnread;
}

export async function refreshMe() {
  try {
    const data = await api('/api/auth/me');
    setMe(data);
    return data;
  } catch (error) {
    if (error.status === 401) {
      state.me = null;
      state.unread = 0;
      state.unreadMessages = 0;
      state.lobbyUnread = 0;
      state.onboarding = null;
      state.banInfo = null;
      state.review = null;
    }
    return null;
  }
}

export function navigate(path, { replace = false } = {}) {
  const target = path.startsWith('#') ? path : `#${path}`;
  if (replace) {
    history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else if (window.location.hash === target) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

export function currentPath() {
  return window.location.hash.replace(/^#/, '') || '/';
}

export function parseLocation() {
  const raw = currentPath();
  const [pathname, search = ''] = raw.split('?');
  return { pathname: pathname || '/', query: new URLSearchParams(search) };
}

export function canView() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canView);
}

export function canMessage() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canMessage);
}

export function canLike() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canLike);
}

export function canComment() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canComment);
}

export function canCommunity() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canCommunity);
}

export function canFull() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canFull);
}

export function canWish() {
  if (!state.me) return false;
  if (state.me.role === 'admin') return true;
  return Boolean(state.onboarding && state.onboarding.canWish);
}

export function isReviewer() {
  return hasAnyRole(state.me, ['moderator', 'lord', 'admin']);
}

export function isAdmin() {
  return state.me && state.me.role === 'admin';
}

export function roleLabel(role) {
  return { pending: '预备岛民', member: '岛民', moderator: '审核员', teacher: '教师', lord: '封臣', chancellor: '宰相', admin: '屿主' }[role] || '';
}

export function hasRole(user, role) {
  return Boolean(user && (user.role === role || (Array.isArray(user.positions) && user.positions.includes(role))));
}

export function hasAnyRole(user, roles) {
  return Boolean(user) && Array.isArray(roles) && roles.some((role) => hasRole(user, role));
}
