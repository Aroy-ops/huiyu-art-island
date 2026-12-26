import { api } from '../api.js';
import { state, navigate, canView, canLike, canFull, canComment, hasRole } from '../store.js';
import {
  icon,
  escapeHtml,
  categoryName,
  statusChip,
  avatarHtml,
  formatDate,
  relativeTime,
  lightbox,
  emptyBlock,
  toast,
  confirmDialog,
  setBusy,
  openModal,
  onboardingLockHtml,
} from '../ui.js';
import { openReportModal } from '../report.js';

async function openVisibilityModal(post, onDone) {
  let users = [];
  try {
    const result = await api('/api/users/options');
    users = result.users || [];
  } catch {
    users = [];
  }
  openModal({
    title: '作品可见范围',
    subtitle: '修改后立即生效。',
    wide: true,
    body: `
      <form class="wish-form" data-visibility-form>
        <div class="field">
          <label for="work-visibility">谁可以看到</label>
          <select class="select" id="work-visibility" name="visibility">
            <option value="public" ${post.visibility === 'public' ? 'selected' : ''}>公开 · 所有人可见</option>
            <option value="private" ${post.visibility === 'private' ? 'selected' : ''}>私密 · 仅自己可见</option>
            <option value="whitelist" ${post.visibility === 'whitelist' ? 'selected' : ''}>部分人可见</option>
            <option value="blacklist" ${post.visibility === 'blacklist' ? 'selected' : ''}>部分人不可见</option>
          </select>
        </div>
        <div class="field visibility-users" data-work-visibility-users>
          <input class="input" type="search" placeholder="搜索要选择的人…" data-work-visibility-search>
          <div class="visibility-users__list">
            ${users.map((user) => `<label class="visibility-user"><input type="checkbox" value="${escapeHtml(user.id)}" ${(post.visibility === 'whitelist' ? post.allowedUserIds : post.hiddenUserIds)?.includes(user.id) ? 'checked' : ''}><span>${escapeHtml(user.nickname)}</span>${user.username ? `<small>@${escapeHtml(user.username)}</small>` : ''}</label>`).join('')}
          </div>
        </div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">保存</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-visibility-form]');
      const box = form.querySelector('[data-work-visibility-users]');
      const select = form.visibility;
      const sync = () => {
        box.hidden = !['whitelist', 'blacklist'].includes(select.value);
      };
      select.addEventListener('change', sync);
      sync();
      form.querySelector('[data-work-visibility-search]')?.addEventListener('input', (event) => {
        const needle = event.target.value.trim().toLowerCase();
        form.querySelectorAll('.visibility-user').forEach((row) => {
          row.hidden = Boolean(needle) && !row.textContent.toLowerCase().includes(needle);
        });
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const visibility = select.value;
        const selected = [...form.querySelectorAll('.visibility-user input:checked')].map((input) => input.value);
        if (['whitelist', 'blacklist'].includes(visibility) && !selected.length) {
          const boxError = form.querySelector('.form-error');
          boxError.textContent = '请至少选择一个人。';
          boxError.hidden = false;
          return;
        }
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true);
        try {
          await api(`/api/posts/${encodeURIComponent(post.id)}`, {
            method: 'PATCH',
            body: {
              visibility,
              allowedUserIds: visibility === 'whitelist' ? selected : [],
              hiddenUserIds: visibility === 'blacklist' ? selected : [],
            },
          });
          close();
          toast('可见范围已保存。', 'success');
          await onDone();
        } catch (error) {
          const boxError = form.querySelector('.form-error');
          boxError.textContent = error.message;
          boxError.hidden = false;
          setBusy(button, false);
        }
      });
    },
  });
}

function commentItem(comment, post, isReply = false) {
  const likeAllowed = Boolean(state.me && canLike());
  const commentAllowed = Boolean(state.me && canComment());
  return `
    <div class="comment-item ${isReply ? 'comment-item--reply' : ''}" data-comment-id="${escapeHtml(comment.id)}">
      ${avatarHtml(comment.user, 'avatar--sm')}
      <div class="comment-main">
        <div class="comment-head">
          <a class="comment-name" href="#/u/${escapeHtml(comment.user.id)}">${escapeHtml(comment.user.nickname)}</a>
          ${comment.replyTo ? `<span class="comment-reply-target">回复 <a href="#/u/${escapeHtml(comment.replyTo.id)}">@${escapeHtml(comment.replyTo.nickname)}</a></span>` : ''}
          ${comment.user.username ? `<span class="comment-handle">@${escapeHtml(comment.user.username)}</span>` : ''}
          <span class="comment-time">${relativeTime(comment.createdAt)}</span>
        </div>
        <p class="comment-content">${escapeHtml(comment.content)}</p>
        <div class="comment-actions">
          <button class="comment-like ${comment.liked ? 'is-active' : ''}" type="button" data-like-comment="${escapeHtml(comment.id)}" ${likeAllowed ? '' : 'disabled'} title="${likeAllowed ? '点赞' : '通过 2 天打卡后可以点赞'}">
            ${icon('heart')}<span>${comment.likeCount || 0}</span>
          </button>
          ${commentAllowed ? `<button class="link-btn" type="button" data-reply-comment="${escapeHtml(comment.id)}" data-reply-name="${escapeHtml(comment.user.nickname)}">回复</button>` : ''}
          <button class="link-btn" type="button" data-report-comment="${escapeHtml(comment.id)}">举报</button>
          ${comment.canDelete ? `<button class="link-btn link-btn--danger" type="button" data-delete-comment="${escapeHtml(comment.id)}">删除</button>` : ''}
        </div>
      </div>
    </div>`;
}

function commentThread(comment, post) {
  const replies = comment.replies || [];
  return `
    <div class="comment-thread" data-thread-id="${escapeHtml(comment.id)}">
      ${commentItem(comment, post)}
      ${
        replies.length
          ? `<div class="comment-replies" data-replies="${escapeHtml(comment.id)}">
              ${replies.map((reply) => commentItem(reply, post, true)).join('')}
            </div>`
          : ''
      }
    </div>`;
}

function commentEndpoint(target) {
  const kind = target && target.kind;
  const base = kind === 'bestowal' ? '/api/bestowals' : kind === 'oc' ? '/api/ocs' : '/api/posts';
  return `${base}/${encodeURIComponent(target.id)}/comments`;
}

function commentPageRoute(target) {
  const kind = target && target.kind;
  const base = kind === 'bestowal' ? '/bestowals' : kind === 'oc' ? '/ocs' : '/work';
  return `${base}/${target.id}`;
}

export function commentsHtml(comments, total, sort, post, options = {}) {
  const me = state.me;
  const commentAllowed = Boolean(me && canComment());
  const bottomComposer = Boolean(options.bottomComposer);
  const composer = commentAllowed
    ? `<form class="comment-form comment-form--top" data-comment-form>
        ${me ? avatarHtml(me, 'avatar--sm') : ''}
        <div class="comment-form__main">
          <textarea class="textarea" name="content" rows="1" maxlength="500" placeholder="说点什么…" required></textarea>
          <div class="form-actions">
            <button class="btn btn--cinnabar btn--small" type="submit">发表评论</button>
          </div>
          <div class="form-error" hidden></div>
        </div>
      </form>`
    : me
      ? `<p class="comment-login-note">${state.onboarding && state.onboarding.commentRemaining ? `再通过 ${state.onboarding.commentRemaining} 天打卡，解锁评论与回复。` : '完成 2 天打卡后解锁评论。'}</p>`
      : `<p class="comment-login-note"><a href="#/login?next=${encodeURIComponent(commentPageRoute(post))}">登录</a>后参与评论区。</p>`;
  return `
    <section class="comments-section ${bottomComposer ? 'comments-section--bottom-composer' : ''}" id="comments">
      <div class="comment-toolbar ${bottomComposer ? 'comment-toolbar--bottom' : ''}">
        ${bottomComposer ? '' : `<div class="comment-composer">${composer}</div>`}
        <div class="comment-sort">
          <button type="button" data-comment-sort="hot" class="${sort === 'hot' ? 'is-active' : ''}">热门</button>
          <button type="button" data-comment-sort="new" class="${sort === 'new' ? 'is-active' : ''}">最新</button>
        </div>
      </div>
      <div class="comment-list" data-comment-list>
        ${
          comments.length
            ? comments.map((comment) => commentThread(comment, post, new Set())).join('')
            : `<div class="comment-empty"><span>${icon('send')}</span><strong>还没有人留下评论</strong><p>第一个说话的人，会被作者记住。</p></div>`
        }
      </div>
      ${bottomComposer ? `<div class="comment-bottom-composer">${composer}</div>` : ''}
    </section>`;
}

export async function renderWork(root, id) {
  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }

  root.innerHTML = `<div class="page"><div class="loading-block"><span class="spinner"></span><span>正在展开画纸…</span></div></div>`;
  let data;
  let commentData = { comments: [], total: 0, sort: 'hot' };
  try {
    data = await api(`/api/posts/${encodeURIComponent(id)}`);
    if (data.post.status === 'approved') {
      commentData = await api(`/api/posts/${encodeURIComponent(id)}/comments?sort=hot`).catch((error) => {
        if (error.code === 'onboarding_view') throw error;
        return { comments: [], total: 0, sort: 'hot' };
      });
    }
  } catch (error) {
    if (error.code === 'onboarding_view') {
      root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
      return;
    }
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock(
      '这幅画不在这里',
      error.message,
      `<a class="btn btn--ghost btn--small" href="#/">回到画廊</a>`,
    )}</div>`;
    return;
  }
  if (!root.isConnected) return;

  const { post, related } = data;
  const me = state.me;
  const canReview =
    post.status === 'pending' && me && (me.role === 'admin' || hasRole(me, 'moderator'));
  const own = me && me.id === post.author.id;
  const isAdmin = me && me.role === 'admin';
  const canSeeStats = Boolean(own || isAdmin);
  const likeAllowed = Boolean(me && canLike());
  const fullAllowed = Boolean(me && canFull());
  const workImages = (Array.isArray(post.images) && post.images.length ? post.images : [post.image]).filter(Boolean);
  const relationship = data.relationship || null;
  const canFollowAuthor = Boolean(me && !own && canFull() && relationship && relationship.canFollow);
  const isFollowingAuthor = Boolean(relationship && relationship.isFollowing);
  const followButton = canFollowAuthor
    ? `<button class="btn btn--small work-follow-btn ${isFollowingAuthor ? 'btn--ghost' : 'btn--cinnabar'}" type="button" data-work-follow aria-pressed="${isFollowingAuthor ? 'true' : 'false'}">${isFollowingAuthor ? '已关注' : '关注'}</button>`
    : '';
  const statsLabel = post.mediaType === 'video' ? '视频数据' : '作品数据';
  const workStatsHtml = canSeeStats
    ? `<div class="work-info-stats">
        <span class="work-info-stats__title">${statsLabel}</span>
        <div class="work-owner-stats" aria-label="${statsLabel}">
          <span class="work-owner-stat" title="浏览次数">${icon('eye')}<b>${post.viewCount || 0}</b><small>浏览</small></span>
          <span class="work-owner-stat" title="点赞数">${icon('heart')}<b>${post.likeCount || 0}</b><small>点赞</small></span>
          <span class="work-owner-stat" title="评论数">${icon('send')}<b>${post.commentCount || 0}</b><small>评论</small></span>
          <span class="work-owner-stat" title="收藏数">${icon('book')}<b>${post.favoriteCount || 0}</b><small>收藏</small></span>
        </div>
      </div>`
    : '';
  const hiddenNote = post.author.hideWorks
    ? `<div class="status-banner status-banner--pending">
        <div>${icon('eye-off')}</div>
        <div>
          <strong>${own ? '你已隐藏这幅作品' : '作者已隐藏作品'}</strong>
          <span class="muted">${own ? '其他人看不到它；你可以在账号设置里重新公开。' : '只有作者、屿主和审核员可以看到。'}</span>
        </div>
      </div>`
    : '';
  const statusNote = post.status !== 'approved'
    ? `
      <div class="status-banner status-banner--${post.status}">
        <div>${icon(post.status === 'rejected' ? 'alert' : 'clock')}</div>
        <div>
          <strong>${post.status === 'pending' ? '这幅作品正在等待审核' : '这幅作品未通过审核'}</strong>
          <span class="muted">${post.status === 'pending' ? '只有你、审核员和屿主可以看到它。通过后会出现在画廊。' : escapeHtml(post.reviewNote || '没有留下审核意见。')}</span>
        </div>
      </div>`
    : '';

  document.title = `${post.title} · 初屿`;

  const reviewInfoHtml = `
    <div class="review-sheet">
      ${hiddenNote}
      ${statusNote}
      ${workStatsHtml}
      <div class="review-sheet__row">
        <span>当前状态</span>
        <b>${post.status === 'approved' ? '已通过审核' : post.status === 'pending' ? '等待审核' : '未通过审核'}</b>
      </div>
      ${
        post.status === 'approved'
          ? `<div class="review-sheet__row"><span>审核人</span><b>${escapeHtml(post.reviewerName || '审核团队')}</b></div>
             <div class="review-sheet__row"><span>审核时间</span><b>${formatDate(post.reviewedAt)}</b></div>`
          : ''
      }
      ${
        post.reviewHistory && post.reviewHistory.length
          ? `<div class="review-record">
              <h4>审核记录</h4>
              ${post.reviewHistory
                .slice()
                .reverse()
                .map(
                  (entry) => `<div class="review-record__item">
                    <span>${escapeHtml(entry.reviewerName || '审核团队')}</span>
                    <b class="review-record__decision review-record__decision--${escapeHtml(entry.decision)}">${entry.decision === 'approve' ? '通过' : entry.decision === 'reject' ? '驳回' : '移除'}</b>
                    <time>${formatDate(entry.at, true)}</time>
                    ${entry.note ? `<p>${escapeHtml(entry.note)}</p>` : ''}
                  </div>`,
                )
                .join('')}
            </div>`
          : ''
      }
      <div class="work-meta">
        <span>HUIYU · ${escapeHtml(post.id.toUpperCase())}</span>
      </div>
      ${
        isAdmin
          ? `<div class="admin-work-actions">
              <button class="link-btn link-btn--danger" type="button" data-admin-delete-post>${icon('trash')}删除这幅作品</button>
              <span>屿主操作 · 不可恢复</span>
            </div>`
          : ''
      }
      ${
        canReview
          ? `<div style="margin-top:18px"><a class="btn btn--ghost btn--small" href="#/review?tab=posts">去审核台处理 ${icon('arrow-right')}</a></div>`
          : ''
      }
      ${
        !own
          ? `<div class="work-info-report"><button class="link-btn" type="button" data-report-work>${icon('alert')} 举报作品</button></div>`
          : ''
      }
    </div>`;

  root.innerHTML = `
    <div class="work-page container">
      <div class="work-topbar">
        <a class="back-link work-topbar__back" href="#/">${icon('arrow-left')}回到画廊</a>
        <div class="work-topbar__author-zone">
          <a class="work-topbar__author" href="#/u/${escapeHtml(post.author.id)}">
            ${avatarHtml(post.author, 'avatar--xs')}
            <span class="work-topbar__author-name">${escapeHtml(post.author.nickname)}</span>
          </a>
        </div>
        <div class="work-topbar__actions">
          ${followButton}
          ${own ? `<button class="icon-btn" type="button" data-edit-visibility aria-label="可见范围" title="可见范围">${icon('eye')}</button>` : ''}
          <button class="icon-btn work-review-btn ${post.status !== 'approved' || post.author.hideWorks ? 'has-alert' : ''}" type="button" data-review-info aria-label="审核信息" title="审核信息">
            ${icon('shield')}
          </button>
        </div>
      </div>
      <article class="work-main">
        <div class="work-canvas ${post.mediaType === 'video' ? 'work-canvas--video' : ''}" ${post.mediaType === 'video' ? '' : 'data-zoom'}>
          ${
            post.mediaType === 'video' && post.video
              ? `<video class="work-video" src="${escapeHtml(post.video)}" controls playsinline preload="metadata"></video>
                 <a class="work-video-mode" href="#/shorts/${escapeHtml(post.id)}">进入短视频模式</a>`
              : `<div class="work-carousel" data-work-carousel>
                  <img class="work-carousel__image" src="${escapeHtml(workImages[0] || '')}" alt="${escapeHtml(post.title)}" data-work-image>
                  ${
                    workImages.length > 1
                      ? `<button class="work-carousel__arrow work-carousel__arrow--prev" type="button" data-work-image-prev aria-label="上一幅">‹</button>
                         <button class="work-carousel__arrow work-carousel__arrow--next" type="button" data-work-image-next aria-label="下一幅">›</button>
                         <div class="work-carousel__counter"><span data-work-image-current>1</span> / ${workImages.length}</div>`
                      : ''
                  }
                </div>`
          }
        </div>
        <div class="work-under">
          <div class="work-under__eyebrow">
            <span class="work-cat">${formatDate(post.createdAt)}</span>
            ${post.status !== 'approved' ? statusChip(post.status) : ''}
          </div>
          <h1 class="work-title">${escapeHtml(post.title)}</h1>
          ${
            post.description
              ? `<p class="work-desc">${escapeHtml(post.description)}</p>`
              : `<p class="work-desc muted">作者没有留下说明，把想象留给看画的人。</p>`
          }
          ${
            post.tags.length
              ? `<div class="work-tags">${post.tags
                  .map((tag) => `<a class="tag" href="#/?tag=${encodeURIComponent(tag)}"># ${escapeHtml(tag)}</a>`)
                  .join('')}</div>`
              : ''
          }
          <div class="work-social">
            <button class="like-btn ${post.liked ? 'is-active' : ''}" type="button" data-like-post ${likeAllowed ? '' : 'disabled'} title="${likeAllowed ? '点赞' : '通过 2 天打卡后可以点赞'}">
              ${icon('heart')}<span>${post.liked ? '已点赞' : '点赞'}</span><b data-like-count>${post.likeCount || 0}</b>
            </button>
            <button class="favorite-btn ${post.favorited ? 'is-active' : ''}" type="button" data-favorite ${fullAllowed ? '' : 'disabled'} title="${fullAllowed ? '收藏' : '通过 7 天打卡后可以收藏'}">
              ${icon('book')}<span>${post.favorited ? '已收藏' : '收藏'}</span><b data-favorite-count>${post.favoriteCount || 0}</b>
            </button>
            <span class="work-social__stat">${icon('send')} <span data-comment-total>${post.commentCount || 0}</span> 条评论</span>
          </div>
        </div>
      </article>
      <div class="work-mobile-bar">
        <button class="work-mobile-comment" type="button" data-scroll-comments>${icon('send')}<span>说点什么…</span></button>
        <button class="work-mobile-action ${post.liked ? 'is-active' : ''}" type="button" data-like-post ${likeAllowed ? '' : 'disabled'}>
          ${icon('heart')}<b data-like-count>${post.likeCount || 0}</b>
        </button>
        <button class="work-mobile-action ${post.favorited ? 'is-active' : ''}" type="button" data-favorite ${fullAllowed ? '' : 'disabled'}>
          ${icon('book')}<b data-favorite-count>${post.favoriteCount || 0}</b>
        </button>
        <button class="work-mobile-action" type="button" data-scroll-comments>
          ${icon('send')}<b data-comment-total>${post.commentCount || 0}</b>
        </button>
      </div>

      ${post.status === 'approved' ? commentsHtml(commentData.comments, commentData.total, commentData.sort, post) : ''}

      ${
        related.length
          ? `<section class="related">
              <div class="section-head">
                <div><h2>更多作品</h2><p>来自同一片海域</p></div>
                <a class="btn btn--quiet btn--small" href="#/">查看全部 ${icon('arrow-right')}</a>
              </div>
              <div class="related-grid">
                ${related
                  .map(
                    (item) => `
                      <a class="related-card" href="#/work/${escapeHtml(item.id)}">
                        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">
                        <span>${escapeHtml(item.title)}</span>
                      </a>`,
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }
    </div>`;

  const canvas = root.querySelector('[data-zoom]');
  let workImageIndex = 0;
  const showWorkImage = (nextIndex) => {
    if (workImages.length < 2) return;
    workImageIndex = (nextIndex + workImages.length) % workImages.length;
    const imageNode = root.querySelector('[data-work-image]');
    if (imageNode) imageNode.src = workImages[workImageIndex];
    const counter = root.querySelector('[data-work-image-current]');
    if (counter) counter.textContent = String(workImageIndex + 1);
  };
  root.querySelector('[data-work-image-prev]')?.addEventListener('click', (event) => {
    event.stopPropagation();
    showWorkImage(workImageIndex - 1);
  });
  root.querySelector('[data-work-image-next]')?.addEventListener('click', (event) => {
    event.stopPropagation();
    showWorkImage(workImageIndex + 1);
  });
  if (canvas) {
    let touchSwiped = false;
    canvas.addEventListener('click', (event) => {
      if (touchSwiped) return;
      if (event.target.closest('[data-work-image-prev],[data-work-image-next]')) return;
      lightbox(workImages[workImageIndex] || post.image, post.title);
    });
    let touchStartX = null;
    let touchStartY = null;
    canvas.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 1) return;
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
      },
      { passive: true },
    );
    canvas.addEventListener(
      'touchend',
      (event) => {
        if (touchStartX === null) return;
        const dx = event.changedTouches[0].clientX - touchStartX;
        const dy = event.changedTouches[0].clientY - touchStartY;
        touchStartX = null;
        touchStartY = null;
        if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
        touchSwiped = true;
        window.setTimeout(() => {
          touchSwiped = false;
        }, 350);
        if (dx < 0) showWorkImage(workImageIndex + 1);
        else showWorkImage(workImageIndex - 1);
      },
      { passive: true },
    );
  }

  root.querySelector('[data-edit-visibility]')?.addEventListener('click', () => {
    openVisibilityModal(post, () => renderWork(root, post.id));
  });

  const workFollowButton = root.querySelector('[data-work-follow]');
  if (workFollowButton) {
    workFollowButton.addEventListener('click', async () => {
      if (workFollowButton.disabled) return;
      const wasFollowing = workFollowButton.getAttribute('aria-pressed') === 'true';
      workFollowButton.disabled = true;
      workFollowButton.textContent = '处理中…';
      try {
        const result = await api(`/api/users/${encodeURIComponent(post.author.id)}/follow`, { method: 'POST' });
        const following = Boolean(result.following);
        workFollowButton.textContent = following ? '已关注' : '关注';
        workFollowButton.setAttribute('aria-pressed', following ? 'true' : 'false');
        workFollowButton.classList.toggle('btn--ghost', following);
        workFollowButton.classList.toggle('btn--cinnabar', !following);
        toast(following ? '已关注。' : '已取消关注。', 'success');
      } catch (error) {
        workFollowButton.textContent = wasFollowing ? '已关注' : '关注';
        toast(error.message, 'error');
      } finally {
        workFollowButton.disabled = false;
      }
    });
  }

  root.querySelector('[data-review-info]')?.addEventListener('click', () => {
    openModal({
      title: '作品信息',
      subtitle: '作品数据、审核状态与作品编号。',
      body: reviewInfoHtml,
      onMount(modal, close) {
        modal.querySelector('[data-admin-delete-post]')?.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: `删除《${post.title}》？`,
            message: '作品会立即从画廊和作者的作品列表移除，这个操作不可恢复。',
            confirmText: '确认删除',
            danger: true,
          });
          if (!ok) return;
          try {
            await api(`/api/posts/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
            close();
            toast('作品已删除。', 'success');
            navigate('/');
          } catch (error) {
            toast(error.message, 'error');
          }
        });
        modal.querySelector('[data-report-work]')?.addEventListener('click', () => {
          if (!me) {
            close();
            navigate(`/login?next=${encodeURIComponent(`/work/${post.id}`)}`);
            return;
          }
          close();
          openReportModal({ type: 'post', id: post.id, title: post.title });
        });
      },
    });
  });

  const adminDelete = root.querySelector('[data-admin-delete-post]');
  if (adminDelete) {
    adminDelete.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: `删除《${post.title}》？`,
        message: '作品会立即从画廊和作者的作品列表移除，这个操作不可恢复。',
        confirmText: '确认删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/posts/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
        toast('作品已删除。', 'success');
        navigate('/');
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  root.querySelectorAll('[data-like-post]').forEach((likeButton) => {
    likeButton.addEventListener('click', async () => {
      if (!me) {
        navigate(`/login?next=${encodeURIComponent(`/work/${post.id}`)}`);
        return;
      }
      if (!likeAllowed) {
        toast('再通过打卡解锁点赞。', 'error');
        return;
      }
      likeButton.disabled = true;
      try {
        const result = await api(`/api/posts/${encodeURIComponent(post.id)}/like`, { method: 'POST' });
        post.liked = result.liked;
        post.likeCount = result.count;
        likeButton.classList.toggle('is-active', result.liked);
        root.querySelectorAll('[data-like-post]').forEach((button) => {
          button.classList.toggle('is-active', result.liked);
          const label = button.querySelector('span');
          if (label) label.textContent = result.liked ? '已点赞' : '点赞';
          const count = button.querySelector('[data-like-count]');
          if (count) count.textContent = result.count;
        });
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        likeButton.disabled = false;
      }
    });
  });

  root.querySelectorAll('[data-favorite]').forEach((favoriteButton) => {
    favoriteButton.addEventListener('click', async () => {
      if (!me) {
        navigate(`/login?next=${encodeURIComponent(`/work/${post.id}`)}`);
        return;
      }
      if (!fullAllowed) {
        toast('再通过打卡解锁收藏。', 'error');
        return;
      }
      favoriteButton.disabled = true;
      try {
        const result = await api(`/api/posts/${encodeURIComponent(post.id)}/favorite`, { method: 'POST' });
        post.favorited = result.favorited;
        post.favoriteCount = result.count;
        favoriteButton.classList.toggle('is-active', result.favorited);
        root.querySelectorAll('[data-favorite]').forEach((button) => {
          button.classList.toggle('is-active', result.favorited);
          const label = button.querySelector('span');
          if (label) label.textContent = result.favorited ? '已收藏' : '收藏';
          const count = button.querySelector('[data-favorite-count]');
          if (count) count.textContent = result.count;
        });
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        favoriteButton.disabled = false;
      }
    });
  });

  root.querySelectorAll('[data-scroll-comments]').forEach((button) => {
    button.addEventListener('click', () => {
      const section = document.getElementById('comments');
      if (!section) {
        toast('这幅作品还没有评论区。', 'info');
        return;
      }
      const input = section.querySelector('[data-comment-form] textarea');
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (input) {
        input.focus({ preventScroll: true });
        window.setTimeout(() => {
          if (document.activeElement !== input) input.focus({ preventScroll: true });
        }, 360);
      } else if (state.me) {
        toast('再通过打卡解锁评论。', 'info');
      }
    });
  });

  if (post.status === 'approved') {
    initComments(root, post, commentData);
  }
}

export function initComments(root, post, initial) {
  let sort = initial.sort || 'hot';
  const expanded = new Set();
  const list = root.querySelector('[data-comment-list]');
  if (!list) return;

  const growTextarea = (textarea, min) => {
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.max(min, textarea.scrollHeight + 2)}px`;
    textarea.style.overflowY = 'hidden';
  };

  const updateTotal = (total) => {
    root.querySelectorAll('[data-comment-total]').forEach((node) => {
      node.textContent = total;
    });
  };

  const bindItems = () => {
    list.querySelectorAll('[data-toggle-replies]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.dataset.toggleReplies;
        const replies = list.querySelector(`[data-replies="${CSS.escape(id)}"]`);
        if (!replies) return;
        const open = replies.hidden;
        replies.hidden = !open;
        if (open) expanded.add(id);
        else expanded.delete(id);
        button.textContent = open ? '收起回复' : `展开 ${replies.querySelectorAll('.comment-item--reply').length} 条回复`;
      });
    });

    list.querySelectorAll('[data-like-comment]').forEach((button) => {
      button.addEventListener('click', async () => {
        if (!state.me) {
          navigate(`/login?next=${encodeURIComponent(commentPageRoute(post))}`);
          return;
        }
        if (!canLike()) {
          toast('再通过打卡解锁点赞。', 'error');
          return;
        }
        button.disabled = true;
        try {
          const result = await api(`/api/comments/${encodeURIComponent(button.dataset.likeComment)}/like`, { method: 'POST' });
          button.classList.toggle('is-active', result.liked);
          button.querySelector('span').textContent = result.count;
        } catch (error) {
          toast(error.message, 'error');
        } finally {
          button.disabled = false;
        }
      });
    });

    list.querySelectorAll('[data-reply-comment]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!state.me) {
          navigate(`/login?next=${encodeURIComponent(commentPageRoute(post))}`);
          return;
        }
        if (!canComment()) {
          toast('再通过打卡解锁回复。', 'error');
          return;
        }
        const item = button.closest('.comment-item');
        if (!item || item.querySelector('.reply-form')) return;
        const form = document.createElement('form');
        form.className = 'reply-form';
        form.innerHTML = `
          <div class="reply-form__to">回复 @${escapeHtml(button.dataset.replyName)}</div>
          <textarea class="textarea" name="content" maxlength="500" placeholder="写下回复…" required></textarea>
          <div class="form-actions"><button class="btn btn--cinnabar btn--small" type="submit">回复</button><button class="link-btn" type="button" data-cancel-reply>取消</button></div>
          <div class="form-error" hidden></div>`;
        const main = item.querySelector('.comment-main');
        (main || item).appendChild(form);
        const textarea = form.querySelector('textarea');
        growTextarea(textarea, 68);
        textarea.addEventListener('input', () => growTextarea(textarea, 68));
        textarea.focus();
        form.querySelector('[data-cancel-reply]').addEventListener('click', () => form.remove());
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          const content = textarea.value.trim();
          if (!content) return;
          const submit = form.querySelector('button[type="submit"]');
          setBusy(submit, true, '回复中…');
          try {
            await api(commentEndpoint(post), {
              method: 'POST',
              body: { content, parentId: button.dataset.replyComment },
            });
            expanded.add(button.dataset.replyComment);
            await refresh();
            toast('回复已发表。', 'success');
          } catch (error) {
            form.querySelector('.form-error').textContent = error.message;
            form.querySelector('.form-error').hidden = false;
            setBusy(submit, false);
          }
        });
      });
    });

    list.querySelectorAll('[data-delete-comment]').forEach((button) => {
      button.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '删除这条评论？',
          message: '删除后不会出现在公开评论区。',
          confirmText: '删除',
          danger: true,
        });
        if (!ok) return;
        try {
          await api(`/api/comments/${encodeURIComponent(button.dataset.deleteComment)}`, { method: 'DELETE' });
          toast('评论已移除。');
          await refresh();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });

    list.querySelectorAll('[data-report-comment]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!state.me) {
          navigate(`/login?next=${encodeURIComponent(commentPageRoute(post))}`);
          return;
        }
        openReportModal({ type: 'comment', id: button.dataset.reportComment, title: '评论举报' });
      });
    });
  };

  const renderList = (comments) => {
    list.innerHTML = comments.length
      ? comments
          .map((comment) => {
            const thread = commentThread(comment, post, expanded);
            return thread;
          })
          .join('')
      : '<p class="comment-empty">评论区还是空的。说点什么，让画知道有人在看。</p>';
    bindItems();
  };

  const refresh = async () => {
    const data = await api(`${commentEndpoint(post)}?sort=${sort}`);
    renderList(data.comments);
    updateTotal(data.total);
  };

  root.querySelectorAll('[data-comment-sort]').forEach((button) => {
    button.addEventListener('click', async () => {
      sort = button.dataset.commentSort;
      root.querySelectorAll('[data-comment-sort]').forEach((item) => item.classList.toggle('is-active', item === button));
      await refresh();
    });
  });

  bindItems();

  const form = root.querySelector('[data-comment-form]');
  if (form) {
    const textarea = form.querySelector('textarea');
    growTextarea(textarea, 38);
    textarea?.addEventListener('input', () => growTextarea(textarea, 38));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const content = form.content.value.trim();
      if (!content) return;
      const button = form.querySelector('button[type="submit"]');
      setBusy(button, true, '发送中…');
      try {
        const result = await api(commentEndpoint(post), {
          method: 'POST',
          body: { content },
        });
        form.reset();
        growTextarea(textarea, 38);
        setBusy(button, false);
        updateTotal(result.count);
        await refresh();
        toast('评论已发表。', 'success');
      } catch (error) {
        form.querySelector('.form-error').textContent = error.message;
        form.querySelector('.form-error').hidden = false;
        setBusy(button, false);
      }
    });
  }
}
