import { api } from '../api.js';
import { state, canView, navigate, roleLabel } from '../store.js';
import {
  icon,
  escapeHtml,
  categoryName,
  loadingBlock,
  emptyBlock,
  formatDate,
  truncate,
  avatarHtml,
  onboardingLockHtml,
} from '../ui.js';

const CATEGORIES = [
  { key: '', label: '全部' },
  { key: 'fanart', label: '同人' },
  { key: 'oc', label: 'OC' },
  { key: 'art', label: '艺术' },
];

function heroHtml(stats) {
  return `
    <section class="hero">
      <div class="container hero-grid">
        <div class="hero-copy">
          <span class="eyebrow">A Dark Art Island · 七日淬炼</span>
          <h1 class="hero-title">${
            state.appearance && state.appearance.heroTitle
              ? escapeHtml(state.appearance.heroTitle).replace(/\n/g, '<br>')
              : '入屿者，<br><span class="brush"><em>痕</em></span>皆判。'
          }</h1>
          <div class="hero-actions">
            ${
              state.me
                ? state.me.role === 'pending'
                  ? `<a class="btn btn--cinnabar btn--large" href="#/studio">继续七日淬炼 ${icon('arrow-right')}</a>`
                  : `<a class="btn btn--cinnabar btn--large" href="#/studio">进入创作中心 ${icon('arrow-right')}</a>`
                : `<a class="btn btn--cinnabar btn--large" href="#/register">申请登岛 ${icon('arrow-right')}</a>`
            }
            <button class="btn btn--ghost btn--large" type="button" data-scroll-gallery>先看看画</button>
          </div>
          <div class="hero-note">
            <span class="pulse"></span>
            <span>今日已有 ${stats.checkinsToday || 0} 位预备岛民留下画作</span>
          </div>
          <div class="hero-stats">
            <div class="stat"><b>${stats.works || 0}</b><span>公开作品</span></div>
            <div class="stat"><b>${stats.creators || 0}</b><span>创作者</span></div>
            <div class="stat"><b>${stats.members || 0}</b><span>正式岛民</span></div>
            <div class="stat"><b>${stats.moderators || 0}</b><span>审核团队</span></div>
          </div>
        </div>
        <div class="hero-sigil" aria-hidden="true">
          <span>EST. MMXXVI</span>
          <i></i>
          <strong>HUIYU</strong>
          <i></i>
          <span>DARK ART DECO</span>
        </div>
      </div>
    </section>`;
}

function galleryCard(post, index) {
  const isVideo = post.mediaType === 'video';
  return `
    <a class="gallery-card ${isVideo ? 'is-video' : ''}" href="${isVideo ? '#/shorts/' : '#/work/'}${escapeHtml(post.id)}" style="--i:${index}">
      <div class="gallery-card__media">
        <img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}" loading="${index < 4 ? 'eager' : 'lazy'}" decoding="async">
        ${isVideo ? '<span class="gallery-video-badge">▶</span>' : ''}
        <span class="gallery-card__cat">${categoryName(post.category)}</span>
      </div>
      <div class="gallery-card__body">
        <h3 class="gallery-card__title">${escapeHtml(post.title)}</h3>
        <div class="gallery-card__meta">
          ${avatarHtml(post.author, 'avatar--sm')}
          <span class="gallery-card__author-name">${escapeHtml(post.author.nickname)}</span>
          <span class="dot"></span>
          <span class="gallery-card__date">${formatDate(post.createdAt)}</span>
        </div>
        ${post.description ? `<p class="gallery-card__excerpt">${escapeHtml(truncate(post.description, 70))}</p>` : ''}
      </div>
    </a>`;
}

function paginationHtml(page, pages) {
  if (pages <= 1) return '';
  const buttons = [];
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const end = Math.min(pages, start + 4);
  if (page > 1) buttons.push(`<a class="page-btn" href="${pageHref(page - 1)}" aria-label="上一页">‹</a>`);
  for (let i = start; i <= end; i += 1) {
    buttons.push(`<a class="page-btn ${i === page ? 'is-active' : ''}" href="${pageHref(i)}">${i}</a>`);
  }
  if (page < pages) buttons.push(`<a class="page-btn" href="${pageHref(page + 1)}" aria-label="下一页">›</a>`);
  return `<div class="pagination">${buttons.join('')}</div>`;
}

function pageHref(page) {
  const query = new URLSearchParams(window.location.hash.split('?')[1] || '');
  if (page <= 1) query.delete('page');
  else query.set('page', String(page));
  const value = query.toString();
  return `#/${value ? `?${value}` : ''}`;
}

function leaderboardHtml(items) {
  if (!items.length) {
    return `<p class="leaderboard-empty">这个时段还没有上榜作品。</p>`;
  }
  return items
    .map(
      (item) => `<a class="leaderboard-item" href="#/work/${escapeHtml(item.id)}">
        <span class="leaderboard-rank">${item.rank}</span>
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">
        <span class="leaderboard-info"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.author ? item.author.nickname : '岛民')} · ${icon('heart')} ${item.likeCount}</small></span>
      </a>`,
    )
    .join('');
}

export async function renderHome(root, query) {
  const category = query.get('category') || '';
  const q = (query.get('q') || '').trim();
  const tag = (query.get('tag') || '').trim();
  const searchType = q && query.get('type') === 'users' ? 'users' : 'posts';
  const page = Math.max(1, Number.parseInt(query.get('page') || '1', 10) || 1);
  const isMobile = window.matchMedia('(max-width: 900px)').matches;
  const showHero = false;
  const showBack = !isMobile && Boolean(q || category || tag);

  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }

  root.innerHTML = `<div class="page">${loadingBlock()}</div>`;
  let data;
  let site;
  let leaderboard = { items: [], period: 'day' };
  try {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (q) params.set('q', q);
    if (tag) params.set('tag', tag);
    params.set('page', String(page));
    params.set('pageSize', '24');
    [data, site, leaderboard] = await Promise.all([
      api(`/api/gallery?${params.toString()}`),
      api('/api/site'),
      api('/api/leaderboard?period=day').catch(() => ({ items: [], period: 'day' })),
    ]);
    state.site = site;
  } catch (error) {
    if (error.code === 'onboarding_view') {
      root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
      return;
    }
    root.innerHTML = `<div class="page container">${emptyBlock('海面起雾了', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;

  const stats = site.stats || {};
  const counts = stats.categories || {};
  const users = Array.isArray(data.users) ? data.users : [];
  const buildHref = (next = {}) => {
    const params = new URLSearchParams();
    const merged = { category, q, tag, type: searchType, ...next };
    if (merged.category) params.set('category', merged.category);
    if (merged.q) params.set('q', merged.q);
    if (merged.tag) params.set('tag', merged.tag);
    if (merged.q && merged.type === 'users') params.set('type', 'users');
    return `#/${params.toString() ? `?${params.toString()}` : ''}`;
  };
  const categoryRail = CATEGORIES.map((item) => {
    const count = item.key ? counts[item.key] || 0 : stats.works || 0;
    return `<a class="rail-link ${category === item.key ? 'is-active' : ''}" href="${buildHref({ category: item.key, tag: '' })}">
      <span>${item.label}</span><b>${count}</b>
    </a>`;
  }).join('');

  const heading = q
    ? searchType === 'users'
      ? `关于「${escapeHtml(q)}」的用户`
      : `关于「${escapeHtml(q)}」的搜索结果`
    : tag
      ? `# ${escapeHtml(tag)}`
      : category
        ? `${categoryName(category)} · 画廊`
        : '画作';
  const subheading = q
    ? searchType === 'users'
      ? `共找到 ${users.length} 位用户`
      : `共找到 ${data.total} 幅作品`
    : tag
      ? `共 ${data.total} 幅作品使用这个标签`
      : category
        ? '所有公开作品均已通过审核'
        : '';

  root.innerHTML = `
    <section class="gallery-section" id="gallery">
      <div class="container">
        ${
          showBack
            ? `<div class="back-home-wrap" style="padding:22px 0 0"><a class="back-link" href="#/">${icon('arrow-left')}回到首页</a></div>`
            : ''
        }
        <div class="gallery-shell">
          <div class="gallery-main">
            <form class="home-search-row" data-home-search role="search">
              <button class="home-search-refresh" type="button" data-gallery-refresh aria-label="刷新作品">${icon('refresh')}</button>
              <div class="home-search-field">
                <input type="search" name="q" value="${escapeHtml(q)}" placeholder="搜索作品、作者…" aria-label="搜索作品或用户">
                <button class="home-search-submit" type="submit" aria-label="搜索作品">${icon('search')}</button>
              </div>
            </form>
            ${
              q
                ? `<div class="search-type-tabs">
                    <a class="${searchType === 'posts' ? 'is-active' : ''}" href="${buildHref({ type: 'posts' })}">作品 <b>${data.total}</b></a>
                    <a class="${searchType === 'users' ? 'is-active' : ''}" href="${buildHref({ type: 'users' })}">用户 <b>${users.length}</b></a>
                  </div>`
                : ''
            }
            <div class="section-head ${q || tag || category ? 'is-results' : ''}" style="${showHero ? '' : 'margin-top:6px'}">
              <div>
                <h2>${heading}</h2>
                <p>${subheading}</p>
              </div>
              <div class="section-head__tools">
                <button class="icon-btn" type="button" data-gallery-refresh aria-label="刷新作品">${icon('refresh')}</button>
                ${tag ? `<a class="btn btn--quiet btn--small" href="${buildHref({ tag: '' })}">清除标签</a>` : ''}
              </div>
            </div>
            ${
              searchType === 'users'
                ? (users.length
                    ? `<div class="search-user-list">${users
                        .map(
                          (user) => `<a class="search-user-card" href="#/u/${escapeHtml(user.id)}">
                            ${avatarHtml(user, 'avatar--lg')}
                            <span class="search-user-card__main">
                              <strong>${escapeHtml(user.nickname)}</strong>
                              <small>${escapeHtml(roleLabel(user.role))}</small>
                              <span>${escapeHtml(user.bio || '这位岛民还没有写下简介。')}</span>
                            </span>
                          </a>`,
                        )
                        .join('')}</div>`
                    : emptyBlock('没有找到这样的用户', '换个昵称关键词试试。', '<a class="btn btn--ghost btn--small" href="#/">回到首页</a>'))
                : (data.items.length
                    ? `<div class="gallery" data-gallery-list>${data.items.map((post, index) => galleryCard(post, index)).join('')}</div>${data.page < data.pages ? '<div class="gallery-sentinel" data-gallery-sentinel><span></span></div>' : ''}`
                    : emptyBlock(
                        q ? '没有找到这样的画' : '画廊还是空的',
                        q ? '换个词试试，或者去看最新作品。' : '第一幅画，往往从一个预备岛民的第七天开始。',
                        `<a class="btn btn--ghost btn--small" href="#/">查看全部作品</a>`,
                      ))
            }
          </div>
          <aside class="home-side">
            <section class="leaderboard-card">
              <div class="leaderboard-head">
                <div><span class="eyebrow">Leaderboard</span><h3>屿上排行</h3></div>
                <div class="leaderboard-tabs" data-leaderboard-tabs>
                  <button type="button" class="is-active" data-period="day">日榜</button>
                  <button type="button" data-period="month">月榜</button>
                </div>
              </div>
              <div class="leaderboard-list" data-leaderboard-list>${leaderboardHtml(leaderboard.items || [])}</div>
            </section>
            <section class="home-quick">
              <span class="eyebrow">Sections</span>
              <a href="#/wishes">${icon('heart')}<span>许愿与恩赐</span></a>
              <a href="#/teaching">${icon('book')}<span>教学区</span></a>
              <a href="#/bestowals">${icon('heart')}<span>馈赠</span></a>
              <a href="#/executions">${icon('shield')}<span>处刑台</span></a>
              <a href="#/worship">${icon('user')}<span>朝拜</span></a>
              <a href="#/jobs">${icon('shield')}<span>申请岗位</span></a>
              <a href="#/tags">${icon('book')}<span>标签</span></a>
            </section>
          </aside>
        </div>
      </div>
    </section>
  `;

  const renderLeaderboard = (items) => {
    const list = root.querySelector('[data-leaderboard-list]');
    if (list) list.innerHTML = leaderboardHtml(items);
  };
  root.querySelectorAll('[data-period]').forEach((button) => {
    button.addEventListener('click', async () => {
      root.querySelectorAll('[data-period]').forEach((item) => item.classList.toggle('is-active', item === button));
      try {
        const result = await api(`/api/leaderboard?period=${button.dataset.period}`);
        renderLeaderboard(result.items || []);
      } catch (error) {
        renderLeaderboard([]);
      }
    });
  });

  const scrollButton = root.querySelector('[data-scroll-gallery]');
  if (scrollButton) {
    scrollButton.addEventListener('click', () => {
      const gallery = document.getElementById('gallery');
      if (gallery) gallery.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  root.querySelectorAll('[data-gallery-refresh]').forEach((button) => {
    button.addEventListener('click', () => renderHome(root, query));
  });
  root.querySelectorAll('[data-home-search]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = form.querySelector('input[name="q"]')?.value.trim() || '';
      navigate(value ? `/?q=${encodeURIComponent(value)}` : '/');
    });
  });

  let nextPage = data.page + 1;
  let loadingMore = false;
  const list = root.querySelector('[data-gallery-list]');
  const sentinel = root.querySelector('[data-gallery-sentinel]');
  const loadMore = async () => {
    if (loadingMore || !list || nextPage > data.pages) return;
    loadingMore = true;
    try {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (q) params.set('q', q);
      if (tag) params.set('tag', tag);
      params.set('page', String(nextPage));
      params.set('pageSize', '24');
      const more = await api(`/api/gallery?${params.toString()}`);
      list.insertAdjacentHTML(
        'beforeend',
        more.items.map((post, index) => galleryCard(post, data.items.length + index)).join(''),
      );
      nextPage += 1;
      if (nextPage > data.pages && sentinel) sentinel.remove();
    } catch (error) {
      if (sentinel) sentinel.innerHTML = `<span>${icon('alert')} 加载失败，稍后再试</span>`;
    } finally {
      loadingMore = false;
    }
  };
  if (sentinel && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { rootMargin: '240px' },
    );
    observer.observe(sentinel);
  }
}
