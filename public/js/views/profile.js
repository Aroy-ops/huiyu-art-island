import { api } from '../api.js';
import { state, canView, canFull, canMessage } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  roleBadge,
  roleBadges,
  roleLabel,
  formatDate,
  loadingBlock,
  emptyBlock,
  toast,
  confirmDialog,
  onboardingLockHtml,
  openModal,
} from '../ui.js';
import { openReportModal } from '../report.js';

function profileGrid(posts) {
  return `<div class="works-grid profile-grid">
    ${posts
      .map(
        (post) => `
          <a class="work-tile" href="${post.mediaType === 'video' ? '#/shorts/' : '#/work/'}${escapeHtml(post.id)}">
            <div class="work-tile__media" style="aspect-ratio:3/4">
              <img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}" loading="lazy" decoding="async">
            </div>
            <div class="work-tile__body">
              <div class="work-tile__title">${escapeHtml(post.title)}</div>
              <div class="work-tile__meta work-tile__meta--author">
                ${avatarHtml(post.author, 'avatar--sm')}
                <span class="work-tile__author-name">${escapeHtml(post.author.nickname)}</span>
              </div>
            </div>
          </a>`,
      )
      .join('')}
  </div>`;
}

export async function renderProfile(root, id) {
  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在找这位创作者…')}</div>`;
  let data;
  try {
    data = await api(`/api/users/${encodeURIComponent(id)}`);
  } catch (error) {
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock(
      '没有找到这位创作者',
      error.message,
      `<a class="btn btn--ghost btn--small" href="#/">回到画廊</a>`,
    )}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const { user, posts, stats } = data;
  const own = state.me && state.me.id === user.id;
  const relationship = data.relationship || {};
  const hashQuery = new URLSearchParams(window.location.hash.split('?')[1] || '');
  const requestedProfileTab = ['liked', 'favorites'].includes(hashQuery.get('tab')) ? hashQuery.get('tab') : 'posts';
  let likedPosts = [];
  let favoritePosts = [];
  if (own) {
    try {
      const [likedData, favoriteData] = await Promise.all([
        api('/api/my/likes'),
        api('/api/my/favorites'),
      ]);
      likedPosts = Array.isArray(likedData.posts) ? likedData.posts : [];
      favoritePosts = Array.isArray(favoriteData.posts) ? favoriteData.posts : [];
    } catch {
      /* 个人页的作品仍然可以正常显示 */
    }
    if (!root.isConnected) return;
  }
  document.title = `${user.nickname} · 初屿`;

  root.innerHTML = `
    <div class="page container">
      <header class="mobile-appbar">
        <a href="#/" aria-label="回到首页">${icon('arrow-left')}</a>
        <h1>${own ? '我的' : escapeHtml(user.nickname)}</h1>
        ${own ? `<a href="#/settings" aria-label="设置">${icon('settings')}</a>` : '<span></span>'}
      </header>
      <a class="back-link" href="#/">${icon('arrow-left')}回到画廊</a>
      <div class="profile-hero">
        <div class="profile-avatar">${avatarHtml(user, 'avatar--lg')}</div>
        <div class="profile-hero__main">
          <div class="profile-name-row">
            <h1 class="profile-hero__name">${escapeHtml(user.nickname)}</h1>
    ${roleBadges(user)}
          </div>
          ${own ? `<p class="profile-hero__handle">@${escapeHtml(user.username || '')} <span class="faint">· 初屿号 ${escapeHtml(user.id)}</span></p>` : ''}
          <p class="profile-hero__bio">${escapeHtml(user.bio || '这位岛民还没有写下简介。')}</p>
          <div class="profile-hero__meta">
            <button type="button" data-follow-list="following"><b>${stats.following || 0}</b><span>关注</span></button>
            <button type="button" data-follow-list="followers"><b>${stats.followers || 0}</b><span>粉丝</span></button>
            <span class="profile-stat"><b>${stats.works}</b><span>作品</span></span>
            <span class="profile-stat"><b>${stats.days}</b><span>创作日</span></span>
          </div>
          <div class="profile-hero__actions">
            ${
              own
                ? `<a class="btn btn--ghost btn--small" href="#/studio">进入创作中心</a>`
                : state.me
                  ? `<div class="profile-actions">
                      ${
                        relationship.canFollow && canFull()
                          ? `<button class="btn ${relationship.isFollowing ? 'btn--ghost' : 'btn--cinnabar'} btn--small" type="button" data-follow-user>${relationship.isFollowing ? '已关注' : '关注'}</button>`
                          : ''
                      }
                      ${
                        relationship.canMessage && canMessage()
                          ? `<a class="btn btn--ghost btn--small" href="#/messages/${escapeHtml(user.id)}">${icon('send')}私信</a>`
                          : ''
                      }
                      <button class="btn btn--ghost btn--small" type="button" data-block-user>${relationship.blockedByMe ? '解除拉黑' : '拉黑'}</button>
                      <button class="link-btn" type="button" data-report-user>举报</button>
                    </div>`
                  : ''
            }
          </div>
        </div>
        <span class="profile-joined">${formatDate(user.createdAt)} 上岛</span>
      </div>

      ${
        user.hideWorks && own
          ? `<div class="status-banner" style="margin-top:26px"><div>${icon('eye-off')}</div><div><strong>你的作品当前已隐藏</strong><span class="muted">其他人无法在画廊、搜索和你的主页看到它们。可以到账号设置重新公开。</span></div></div>`
          : ''
      }

      ${
        own
          ? `<div class="section-head" style="margin-top:42px">
              <div><h2>我的板块</h2><p>发布的作品、我喜欢和收藏的画</p></div>
            </div>
            <div class="profile-shelf-tabs" role="tablist" aria-label="我的作品分类">
              <button class="profile-shelf-tab ${requestedProfileTab === 'posts' ? 'is-active' : ''}" type="button" data-profile-tab="posts">发布的作品 <b>${posts.length}</b></button>
              <button class="profile-shelf-tab ${requestedProfileTab === 'liked' ? 'is-active' : ''}" type="button" data-profile-tab="liked">我喜欢 <b>${likedPosts.length}</b></button>
              <button class="profile-shelf-tab ${requestedProfileTab === 'favorites' ? 'is-active' : ''}" type="button" data-profile-tab="favorites">收藏 <b>${favoritePosts.length}</b></button>
            </div>
            <div class="profile-shelf-panel" data-profile-panel="posts" ${requestedProfileTab === 'posts' ? '' : 'hidden'}>
              ${
                data.worksHidden
                  ? emptyBlock('这位创作者隐藏了作品', '作品暂时不公开，等创作者重新公开后再来看吧。')
                  : posts.length
                    ? profileGrid(posts)
                    : emptyBlock('还没有公开作品', '去创作中心发布第一幅作品吧。')
              }
            </div>
            <div class="profile-shelf-panel" data-profile-panel="liked" ${requestedProfileTab === 'liked' ? '' : 'hidden'}>
              ${likedPosts.length ? profileGrid(likedPosts) : emptyBlock('还没有喜欢的作品', '在作品页点「喜欢」，喜欢的画会留在这里。')}
            </div>
            <div class="profile-shelf-panel" data-profile-panel="favorites" ${requestedProfileTab === 'favorites' ? '' : 'hidden'}>
              ${favoritePosts.length ? profileGrid(favoritePosts) : emptyBlock('还没有收藏', '在作品页点「收藏」，喜欢的画会留在这里。')}
            </div>`
          : `<div class="section-head" style="margin-top:42px">
              <div><h2>作品</h2><p>${data.worksHidden ? '作品已隐藏' : `${posts.length} 幅公开作品`}</p></div>
            </div>
            ${
              data.worksHidden
                ? emptyBlock('这位创作者隐藏了作品', '作品暂时不公开，等创作者重新公开后再来看吧。')
                : posts.length
                  ? profileGrid(posts)
                  : emptyBlock('还没有公开作品', '这位创作者还在酝酿第一幅画。')
            }`
      }
    </div>`;

  const blockButton = root.querySelector('[data-block-user]');
  root.querySelectorAll('[data-profile-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = button.dataset.profileTab;
      root.querySelectorAll('[data-profile-tab]').forEach((tab) => {
        tab.classList.toggle('is-active', tab === button);
      });
      root.querySelectorAll('[data-profile-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.profilePanel !== target;
      });
    });
  });

  if (blockButton) {
    blockButton.addEventListener('click', async () => {
      const blocked = relationship.blockedByMe;
      const ok = await confirmDialog({
        title: blocked ? `解除对 ${user.nickname} 的拉黑？` : `拉黑 ${user.nickname}？`,
        message: blocked
          ? '解除后对方可以再次给你发私信、评论你的作品。'
          : '拉黑后，对方将无法给你发私信，也不能评论你的作品。',
        confirmText: blocked ? '解除拉黑' : '确认拉黑',
        danger: !blocked,
      });
      if (!ok) return;
      try {
        const result = await api(`/api/blocks/${encodeURIComponent(user.id)}`, { method: 'POST' });
        toast(result.message || '操作完成。', 'success');
        await renderProfile(root, id);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  const followButton = root.querySelector('[data-follow-user]');
  if (followButton) {
    followButton.addEventListener('click', async () => {
      try {
        await api(`/api/users/${encodeURIComponent(user.id)}/follow`, { method: 'POST' });
        toast(relationship.isFollowing ? '已取消关注。' : '已关注。', 'success');
        await renderProfile(root, id);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  root.querySelectorAll('[data-follow-list]').forEach((button) => {
    button.addEventListener('click', async () => {
      const kind = button.dataset.followList;
      try {
        const data = await api(`/api/users/${encodeURIComponent(user.id)}/${kind}`);
        openModal({
          title: kind === 'followers' ? '粉丝' : '关注',
          subtitle: `${data.total} 位岛民`,
          body: data.users.length
            ? `<div class="follow-list">${data.users
                .map(
                  (item) => `<a class="follow-list__item" href="#/u/${escapeHtml(item.id)}">
                    ${avatarHtml(item, 'avatar--sm')}
                    <span><strong>${escapeHtml(item.nickname)}</strong><small>${item.username ? `@${escapeHtml(item.username)} · ` : ''}${roleBadges(item)}</small></span>
                  </a>`,
                )
                .join('')}</div>`
            : `<p class="faint" style="font-size:12px">${kind === 'followers' ? '还没有粉丝。' : '还没有关注任何人。'}</p>`,
        });
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const reportButton = root.querySelector('[data-report-user]');
  if (reportButton) {
    reportButton.addEventListener('click', () => {
      openReportModal({ type: 'user', id: user.id, title: user.nickname });
    });
  }
}
