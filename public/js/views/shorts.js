import { api } from '../api.js';
import { state, navigate, canView, canLike, canFull } from '../store.js';
import { icon, escapeHtml, avatarHtml, loadingBlock, emptyBlock, onboardingLockHtml, toast } from '../ui.js';
import { commentsHtml, initComments } from './work.js';

export async function renderShorts(root, id) {
  if (!canView()) {
    document.body.classList.remove('shorts-mode');
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `${loadingBlock('正在打开短视频…')}`;
  let data;
  try {
    data = await api('/api/gallery?pageSize=48');
  } catch (error) {
    document.body.classList.remove('shorts-mode');
    root.innerHTML = `<div class="page container">${emptyBlock('短视频暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const items = data.items || [];
  if (id && !items.some((item) => item.id === id)) {
    try {
      const one = await api(`/api/posts/${encodeURIComponent(id)}`);
      if (one.post && one.post.status === 'approved') items.unshift(one.post);
    } catch {
      // 找不到时从第一项开始。
    }
  }
  const startIndex = Math.max(0, items.findIndex((item) => item.id === id));
  if (!items.length) {
    document.body.classList.remove('shorts-mode');
    root.innerHTML = `<div class="page container">${emptyBlock('还没有可以浏览的作品', '发布第一幅作品或视频吧。')}</div>`;
    return;
  }
  document.body.classList.add('shorts-mode');
  root.innerHTML = `
    <div class="shorts-page">
      <button class="shorts-back" type="button" data-shorts-back aria-label="返回">${icon('arrow-left')}</button>
      <div class="shorts-feed" data-shorts-feed>
        ${items
          .map(
            (post, index) => `
              <section class="short-slide" data-short-id="${escapeHtml(post.id)}" data-index="${index}">
                <div class="short-media">
                  ${
                    post.mediaType === 'video' && post.video
                      ? `<video class="short-video" data-src="${escapeHtml(post.video)}" poster="${escapeHtml(post.image)}" loop playsinline preload="none"></video><button class="short-play" type="button" data-short-play aria-label="播放视频">▶</button>`
                      : `<img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}">`
                  }
                </div>
                <div class="short-rail">
                  <button class="short-rail__btn ${post.liked ? 'is-active' : ''}" type="button" data-short-like="${escapeHtml(post.id)}" aria-label="点赞">
                    ${icon('heart')}<b data-short-like-count>${post.likeCount || 0}</b>
                  </button>
                  <button class="short-rail__btn" type="button" data-short-comment="${escapeHtml(post.id)}" aria-label="评论">
                    ${icon('send')}<b>${post.commentCount || 0}</b>
                  </button>
                  <button class="short-rail__btn ${post.favorited ? 'is-active' : ''}" type="button" data-short-favorite="${escapeHtml(post.id)}" aria-label="收藏">
                    ${icon('book')}<b data-short-favorite-count>${post.favoriteCount || 0}</b>
                  </button>
                </div>
                <div class="short-overlay">
                  <div class="short-author">
                    ${avatarHtml(post.author, 'avatar--sm')}
                    <span>${escapeHtml(post.author ? post.author.nickname : '岛民')}</span>
                  </div>
                  <h2>${escapeHtml(post.title)}</h2>
                  ${post.description ? `<p>${escapeHtml(post.description.slice(0, 120))}</p>` : ''}
                  <div class="short-actions">
                    ${post.mediaType === 'video' ? `<button type="button" data-short-sound aria-label="切换声音">${icon('send')}静音</button>` : ''}
                    <a href="#/work/${escapeHtml(post.id)}">查看详情 ${icon('arrow-right')}</a>
                  </div>
                </div>
              </section>`,
          )
          .join('')}
      </div>
      <div class="short-comments-backdrop" data-short-comments-backdrop></div>
      <section class="short-comments" data-short-comments aria-label="评论" aria-hidden="true">
        <div class="short-comments__head">
          <span class="short-comments__grab" aria-hidden="true"></span>
          <h3>评论</h3>
          <button class="short-comments__close" type="button" data-short-comments-close aria-label="关闭评论">${icon('close')}</button>
        </div>
        <div class="short-comments__body" data-short-comments-body></div>
      </section>
    </div>`;

  const commentDrawer = root.querySelector('[data-short-comments]');
  const commentBackdrop = root.querySelector('[data-short-comments-backdrop]');
  const commentBody = root.querySelector('[data-short-comments-body]');
  let commentsRequest = 0;
  const closeShortComments = () => {
    commentDrawer?.classList.remove('is-open');
    commentBackdrop?.classList.remove('is-open');
    commentDrawer?.setAttribute('aria-hidden', 'true');
    commentsRequest += 1;
  };
  const openShortComments = async (postId) => {
    const post = items.find((item) => item.id === postId);
    if (!post || !commentDrawer || !commentBody) return;
    commentDrawer.classList.add('is-open');
    commentBackdrop?.classList.add('is-open');
    commentDrawer.setAttribute('aria-hidden', 'false');
    const requestId = ++commentsRequest;
    commentBody.innerHTML = loadingBlock('正在打开评论…');
    let commentData;
    try {
      commentData = await api(`/api/posts/${encodeURIComponent(postId)}/comments?sort=hot`);
    } catch (error) {
      if (requestId !== commentsRequest) return;
      commentBody.innerHTML = commentsHtml([], 0, 'hot', post, { bottomComposer: true });
      initComments(commentBody, post, { comments: [], total: 0, sort: 'hot' });
      return;
    }
    if (requestId !== commentsRequest || !commentDrawer.classList.contains('is-open')) return;
    commentBody.innerHTML = commentsHtml(commentData.comments || [], commentData.total || 0, commentData.sort || 'hot', post, { bottomComposer: true });
    initComments(commentBody, post, commentData);
  };

  const feed = root.querySelector('[data-shorts-feed]');
  const setShortHeight = () => {
    document.documentElement.style.setProperty('--short-height', `${window.innerHeight}px`);
  };
  setShortHeight();
  window.addEventListener('resize', setShortHeight);
  window.addEventListener('hashchange', () => window.removeEventListener('resize', setShortHeight), { once: true });
  const slides = [...root.querySelectorAll('.short-slide')];
  const start = slides[startIndex];
  if (start) start.scrollIntoView({ block: 'start' });
  root.querySelector('[data-shorts-back]')?.addEventListener('click', () => {
    if (window.history.length > 1) history.back();
    else navigate('/');
  });
  root.querySelector('[data-short-comments-close]')?.addEventListener('click', closeShortComments);
  commentBackdrop?.addEventListener('click', closeShortComments);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && commentDrawer?.classList.contains('is-open')) closeShortComments();
  });
  const viewedIds = new Set();
  const playVisible = (index) => {
    slides.forEach((slide, i) => {
      const video = slide.querySelector('video');
      if (!video) return;
      if (i === index) {
        if (!video.getAttribute('src') && video.dataset.src) {
          video.src = video.dataset.src;
          video.load();
        }
        video.muted = false;
        video.play().then(() => slide.classList.add('is-playing')).catch(() => slide.classList.remove('is-playing'));
      } else {
        video.pause();
        slide.classList.remove('is-playing');
      }
    });
    const post = items[index];
    if (post && !viewedIds.has(post.id)) {
      viewedIds.add(post.id);
      api(`/api/posts/${encodeURIComponent(post.id)}/view`, { method: 'POST', body: {} }).catch(() => {});
    }
  };
  let current = startIndex;
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const index = Number(visible.target.dataset.index);
        if (Number.isFinite(index) && index !== current) {
          current = index;
          playVisible(index);
        }
      },
      { root: feed, threshold: 0.6 },
    );
    slides.forEach((slide) => observer.observe(slide));
  }
  playVisible(startIndex);
  root.querySelectorAll('[data-short-like]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!state.me) {
        navigate(`/login?next=${encodeURIComponent(`/shorts/${button.dataset.shortLike}`)}`);
        return;
      }
      if (!canLike()) {
        toast('再通过打卡解锁点赞。', 'error');
        return;
      }
      try {
        const result = await api(`/api/posts/${encodeURIComponent(button.dataset.shortLike)}/like`, { method: 'POST' });
        root.querySelectorAll(`[data-short-like="${CSS.escape(button.dataset.shortLike)}"]`).forEach((node) => {
          node.classList.toggle('is-active', result.liked);
          const count = node.querySelector('[data-short-like-count]');
          if (count) count.textContent = result.count;
        });
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-short-favorite]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!state.me) {
        navigate(`/login?next=${encodeURIComponent(`/shorts/${button.dataset.shortFavorite}`)}`);
        return;
      }
      if (!canFull()) {
        toast('再通过打卡解锁收藏。', 'error');
        return;
      }
      try {
        const result = await api(`/api/posts/${encodeURIComponent(button.dataset.shortFavorite)}/favorite`, { method: 'POST' });
        root.querySelectorAll(`[data-short-favorite="${CSS.escape(button.dataset.shortFavorite)}"]`).forEach((node) => {
          node.classList.toggle('is-active', result.favorited);
          const count = node.querySelector('[data-short-favorite-count]');
          if (count) count.textContent = result.count;
        });
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-short-comment]').forEach((button) => {
    button.addEventListener('click', () => {
      openShortComments(button.dataset.shortComment);
    });
  });
  root.querySelectorAll('[data-short-play]').forEach((button) => {
    button.addEventListener('click', () => {
      const slide = button.closest('.short-slide');
      const video = slide && slide.querySelector('video');
      if (!video) return;
      if (!video.getAttribute('src') && video.dataset.src) {
        video.src = video.dataset.src;
        video.load();
      }
      video.muted = false;
      video.play().then(() => slide.classList.add('is-playing')).catch(() => {});
    });
  });
  root.querySelectorAll('video').forEach((video) => {
    video.addEventListener('play', () => video.closest('.short-slide')?.classList.add('is-playing'));
    video.addEventListener('pause', () => video.closest('.short-slide')?.classList.remove('is-playing'));
  });
  root.querySelectorAll('[data-short-sound]').forEach((button) => {
    button.addEventListener('click', () => {
      const slide = button.closest('.short-slide');
      const video = slide && slide.querySelector('video');
      if (!video) return;
      video.muted = !video.muted;
      button.textContent = video.muted ? '声音' : '静音';
    });
  });
}
