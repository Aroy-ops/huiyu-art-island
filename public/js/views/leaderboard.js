import { api } from '../api.js';
import { state, canView } from '../store.js';
import {
  icon,
  escapeHtml,
  loadingBlock,
  emptyBlock,
  onboardingLockHtml,
} from '../ui.js';

function rankCard(item) {
  const cover = item.image
    ? `<img class="rank-card__cover" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">`
    : `<span class="rank-card__cover rank-card__cover--empty">${icon('palette')}</span>`;
  return `
    <a class="rank-card rank-card--${item.rank}" href="#/work/${escapeHtml(item.id)}">
      <span class="rank-card__no">${String(item.rank).padStart(2, '0')}</span>
      ${cover}
      <span class="rank-card__main">
        <strong>${escapeHtml(item.title)}</strong>
        <small>${escapeHtml(item.author ? item.author.nickname : '岛民')}</small>
      </span>
      <span class="rank-card__likes">${icon('heart')}<b>${item.likeCount}</b><small>赞</small></span>
    </a>`;
}

export async function renderLeaderboard(root, query = new URLSearchParams()) {
  const period = query.get('period') === 'month' ? 'month' : 'day';
  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在统计排行…')}</div>`;
  let data;
  try {
    data = await api(`/api/leaderboard?period=${period}`);
  } catch (error) {
    if (error.code === 'onboarding_view') {
      root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
      return;
    }
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock('排行暂时打不开', error.message, '', 'wishes')}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const items = data.items || [];
  root.innerHTML = `
    <div class="page container container--narrow rank-page">
      <div class="rank-head">
        <div>
          <span class="eyebrow">Leaderboard</span>
          <h1>屿上排行</h1>
          <p>${period === 'day' ? '今日点赞榜 · 每天 00:00 重新统计' : '本月点赞榜 · 每月 1 日重新统计'}</p>
        </div>
        <div class="rank-tabs" role="tablist" aria-label="排行时间范围">
          <a class="${period === 'day' ? 'is-active' : ''}" href="#/leaderboard?period=day">日榜</a>
          <a class="${period === 'month' ? 'is-active' : ''}" href="#/leaderboard?period=month">月榜</a>
        </div>
      </div>
      <div class="rank-legend">
        <span>${icon('heart')} 按作品获得的点赞数排序</span>
        <span>${period === 'day' ? '今日' : '本月'}前 10 名</span>
      </div>
      ${
        items.length
          ? `<div class="rank-items">${items.map(rankCard).join('')}</div>`
          : emptyBlock(
              period === 'day' ? '今天还没有作品上榜' : '这个月还没有作品上榜',
              '给喜欢的作品点个赞，让它们出现在这里吧。',
              '<a class="btn btn--ghost btn--small" href="#/">去逛画廊</a>',
              'wishes',
            )
      }
    </div>`;
}
