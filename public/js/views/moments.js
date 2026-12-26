import { api } from '../api.js';
import { state, canCommunity, canFull, navigate } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  relativeTime,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  lightbox,
  fileToDataUrl,
  confirmDialog,
  onboardingLockHtml,
} from '../ui.js';

function momentImageList(moment) {
  return (Array.isArray(moment.images) && moment.images.length ? moment.images : moment.image ? [moment.image] : []).filter(Boolean);
}

function renderMomentImages(moment) {
  const images = momentImageList(moment);
  if (!images.length) return '';
  const gridClass = images.length > 1 ? `moment-images--multi ${images.length === 2 ? 'moment-images--cols-2' : 'moment-images--cols-3'}` : '';
  return `<div class="moment-images ${gridClass}">${images
    .map(
      (src, index) =>
        `<button class="moment-image" type="button" data-moment-image="${escapeHtml(src)}"><img src="${escapeHtml(src)}" alt="动态图片 ${index + 1}" loading="lazy"></button>`,
    )
    .join('')}</div>`;
}

function renderMoment(moment, { detail = false } = {}) {
  return `
    <article class="moment-card" data-moment="${moment.id}">
      <div class="moment-head">
        ${avatarHtml(moment.author || { nickname: '岛民', hue: 14 }, 'avatar--sm')}
        <div class="moment-head__info"><strong>${escapeHtml(moment.author ? moment.author.nickname : '岛民')}</strong><span>${relativeTime(moment.createdAt)}</span></div>
        ${
          moment.canFollow && canFull()
            ? `<button class="btn btn--small moment-follow-btn ${moment.isFollowing ? 'btn--ghost' : 'btn--cinnabar'}" type="button" data-moment-follow="${escapeHtml(moment.author.id)}" aria-pressed="${moment.isFollowing ? 'true' : 'false'}">${moment.isFollowing ? '已关注' : '关注'}</button>`
            : ''
        }
        ${moment.visibility === 'followers' ? '<span class="moment-lock">仅粉丝</span>' : ''}
      </div>
      ${moment.content ? `<p class="moment-content">${escapeHtml(moment.content)}</p>` : ''}
      ${renderMomentImages(moment)}
      <div class="moment-actions">
        <button class="${moment.liked ? 'is-liked' : ''}" type="button" data-moment-like="${moment.id}">${icon('heart')} ${moment.likeCount}</button>
        ${
          detail
            ? `<span class="moment-comment-count">${icon('send')}<span>评论</span><b>${moment.commentCount}</b></span>`
            : `<a class="moment-comment-link" href="#/moments/${escapeHtml(moment.id)}" aria-label="查看评论" title="查看评论">${icon('send')}<span>评论</span><b>${moment.commentCount}</b></a>`
        }
        ${moment.canDelete ? `<button class="delete-fx" type="button" data-moment-delete="${moment.id}" aria-label="撤回动态" title="撤回">${icon('trash')}</button>` : ''}
      </div>
    </article>`;
}

function bindMomentFollow(root) {
  root.querySelectorAll('[data-moment-follow]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      const followerId = button.dataset.momentFollow;
      const wasFollowing = button.getAttribute('aria-pressed') === 'true';
      const oldText = button.textContent;
      button.disabled = true;
      button.textContent = '处理中…';
      try {
        const result = await api(`/api/users/${encodeURIComponent(followerId)}/follow`, { method: 'POST' });
        const following = Boolean(result.following);
        root.querySelectorAll('[data-moment-follow]').forEach((node) => {
          if (node.dataset.momentFollow !== followerId) return;
          node.disabled = false;
          node.textContent = following ? '已关注' : '关注';
          node.setAttribute('aria-pressed', following ? 'true' : 'false');
          node.classList.toggle('btn--ghost', following);
          node.classList.toggle('btn--cinnabar', !following);
        });
        toast(following ? '已关注。' : '已取消关注。', 'success');
      } catch (error) {
        button.textContent = oldText || (wasFollowing ? '已关注' : '关注');
        button.disabled = false;
        toast(error.message, 'error');
      }
    });
  });
}

export async function renderMoments(root, query = new URLSearchParams()) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在打开动态…')}</div>`;
  const tab = query.get('tab') === 'following' ? 'following' : 'all';
  let data;
  try {
    data = await api(tab === 'following' ? '/api/moments?scope=following' : '/api/moments');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('动态暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const timelineMoments = Array.isArray(data.moments) ? data.moments : [];
  const allHtml = `
      <section class="moment-compose">
        <form data-moment-form>
          <textarea class="textarea" name="content" maxlength="2000" rows="3" placeholder="写下此刻的想法…"></textarea>
          <div class="moment-draft-images" data-moment-compose-preview hidden></div>
          <div class="moment-compose__row">
            <label class="compose-add" aria-label="添加图片" title="添加图片（最多 9 张）">${icon('plus')}<input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
            <select class="select" name="visibility"><option value="public">所有人可见</option><option value="followers">仅粉丝可见</option></select>
            <button class="btn btn--cinnabar btn--small moment-publish-btn" type="submit">发布动态</button>
          </div>
          <div class="form-error" hidden></div>
        </form>
      </section>
      <div class="moment-list">
        ${
          timelineMoments.length
            ? timelineMoments.map(renderMoment).join('')
            : tab === 'following'
              ? emptyBlock('还没有关注动态', '关注喜欢的岛民后，他们的动态会出现在这里。', `<a class="btn btn--ghost btn--small" href="#/moments">查看全部动态</a>`)
              : emptyBlock('还没有动态', '发布第一条动态吧。')
        }
      </div>`;
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head mobile-page-head">
        <div><span class="eyebrow">Island feed</span><h1>动态</h1></div>
        <div class="page-head__side"><button class="icon-btn" type="button" data-moments-refresh aria-label="刷新动态">${icon('refresh')}</button></div>
      </div>
      <nav class="tabs moments-tabs" aria-label="动态分类">
        <a class="tab ${tab === 'all' ? 'is-active' : ''}" href="#/moments">全部动态</a>
        <a class="tab ${tab === 'following' ? 'is-active' : ''}" href="#/moments?tab=following">关注</a>
      </nav>
      ${allHtml}
    </div>`;

  const form = root.querySelector('[data-moment-form]');
  const composeImageInput = form?.querySelector('input[name="images"]');
  const composeDraft = form?.querySelector('[data-moment-compose-preview]');
  let draftUrls = [];
  const clearDraftUrls = () => {
    draftUrls.forEach((url) => URL.revokeObjectURL(url));
    draftUrls = [];
  };
  const renderDraftPreview = () => {
    if (!composeDraft || !composeImageInput) return;
    clearDraftUrls();
    const files = Array.from(composeImageInput.files || []);
    if (!files.length) {
      composeDraft.hidden = true;
      composeDraft.innerHTML = '';
      return;
    }
    draftUrls = files.map((file) => URL.createObjectURL(file));
    composeDraft.hidden = false;
    composeDraft.innerHTML = `<div class="moment-draft-images__note">已选择 ${files.length} 张图片</div>${draftUrls
      .map(
        (url, index) =>
          `<div class="moment-draft-image"><img src="${url}" alt="待发布图片 ${index + 1}"><button type="button" data-remove-draft-image="${index}" aria-label="移除这张图片">×</button></div>`,
      )
      .join('')}`;
  };
  composeImageInput?.addEventListener('change', renderDraftPreview);
  composeDraft?.addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-remove-draft-image]');
    if (!removeButton || !composeImageInput) return;
    const index = Number(removeButton.dataset.removeDraftImage);
    const files = Array.from(composeImageInput.files || []);
    files.splice(index, 1);
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    composeImageInput.files = transfer.files;
    renderDraftPreview();
  });
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const files = Array.from(composeImageInput?.files || []);
    if (files.length > 9) {
      const box = form.querySelector('.form-error');
      box.textContent = '最多上传 9 张图片，请移除多余图片。';
      box.hidden = false;
      return;
    }
    setBusy(button, true, '发布中…');
    try {
      const body = { content: form.content.value.trim(), visibility: form.visibility.value };
      if (files.length) {
        body.images = [];
        for (const file of files) body.images.push(await fileToDataUrl(file));
      }
      await api('/api/moments', { method: 'POST', body });
      clearDraftUrls();
      toast('动态已发布。', 'success');
      if (tab === 'following') navigate('/moments');
      else await renderMoments(root, query);
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });

  root.querySelector('[data-moments-refresh]')?.addEventListener('click', () => renderMoments(root, query));
  root.querySelectorAll('[data-moment-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '撤回这条动态？',
        message: '撤回后动态、点赞和评论都会消失。',
        confirmText: '撤回',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/moments/${button.dataset.momentDelete}`, { method: 'DELETE' });
        toast('动态已撤回。', 'success');
        await renderMoments(root, query);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-moment-like]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api(`/api/moments/${button.dataset.momentLike}/like`, { method: 'POST' });
        await renderMoments(root, query);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-moment-comment]').forEach((formElement) => {
    formElement.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = formElement.querySelector('button');
      setBusy(button, true);
      try {
        await api(`/api/moments/${formElement.dataset.momentComment}/comments`, {
          method: 'POST',
          body: { content: formElement.content.value.trim() },
        });
        await renderMoments(root, query);
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
  root.querySelectorAll('[data-moment-image]').forEach((button) => {
    button.addEventListener('click', () => lightbox(button.dataset.momentImage));
  });
  bindMomentFollow(root);
}

export async function renderMomentDetail(root, id, query = new URLSearchParams()) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在打开这条动态…')}</div>`;
  let data;
  try {
    data = await api(`/api/moments/${encodeURIComponent(id)}`);
  } catch (error) {
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock(
      '这条动态打不开',
      error.message,
      `<a class="btn btn--ghost btn--small" href="#/moments">${icon('arrow-left')}返回动态</a>`,
    )}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const moment = data.moment;
  root.innerHTML = `
    <div class="page container container--narrow moment-detail-page">
      <div class="moment-detail-head">
        <a class="back-link" href="#/moments">${icon('arrow-left')}返回动态</a>
        <button class="icon-btn" type="button" data-moment-detail-refresh aria-label="刷新动态">${icon('refresh')}</button>
      </div>
      ${renderMoment(moment, { detail: true })}
      <section class="moment-comments-panel">
        <div class="section-head">
          <div><h2>评论区</h2><p>${moment.commentCount || 0} 条评论</p></div>
        </div>
        <div class="moment-detail-comments">
          ${
            moment.comments && moment.comments.length
              ? moment.comments
                  .map(
                    (comment) => `<div class="moment-comment">
                      ${avatarHtml(comment.author || { nickname: '岛民', hue: 14 }, 'avatar--sm')}
                      <div class="moment-comment__body">
                        <div class="moment-comment__meta">
                          <strong>${escapeHtml(comment.author ? comment.author.nickname : '岛民')}</strong>
                          <time>${relativeTime(comment.createdAt)}</time>
                        </div>
                        <p>${escapeHtml(comment.content)}</p>
                      </div>
                    </div>`,
                  )
                  .join('')
              : emptyBlock('还没有评论', '留下第一条评论吧。')
          }
        </div>
        <form class="moment-detail-comment-form" data-moment-comment="${escapeHtml(moment.id)}">
          <input class="input" name="content" maxlength="500" placeholder="说点什么…" required>
          <button class="btn btn--cinnabar btn--small" type="submit">发送</button>
        </form>
      </section>
    </div>`;

  const reload = () => renderMomentDetail(root, id, query);
  root.querySelector('[data-moment-detail-refresh]')?.addEventListener('click', reload);
  root.querySelectorAll('[data-moment-image]').forEach((button) => {
    button.addEventListener('click', () => lightbox(button.dataset.momentImage));
  });
  const commentForm = root.querySelector('[data-moment-comment]');
  commentForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = commentForm.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      await api(`/api/moments/${encodeURIComponent(moment.id)}/comments`, {
        method: 'POST',
        body: { content: commentForm.content.value.trim() },
      });
      await reload();
    } catch (error) {
      toast(error.message, 'error');
      setBusy(button, false);
    }
  });
  root.querySelector('[data-moment-like]')?.addEventListener('click', async () => {
    try {
      await api(`/api/moments/${encodeURIComponent(moment.id)}/like`, { method: 'POST' });
      await reload();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  root.querySelector('[data-moment-delete]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '撤回这条动态？',
      message: '撤回后动态、点赞和评论都会消失。',
      confirmText: '撤回',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/moments/${encodeURIComponent(moment.id)}`, { method: 'DELETE' });
      toast('动态已撤回。', 'success');
      navigate('/moments');
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  bindMomentFollow(root);
}
