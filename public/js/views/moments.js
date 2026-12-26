import { api } from '../api.js';
import { state, canCommunity } from '../store.js';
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

function renderMoment(moment) {
  return `
    <article class="moment-card" data-moment="${moment.id}">
      <div class="moment-head">
        ${avatarHtml(moment.author || { nickname: '岛民', hue: 14 }, 'avatar--sm')}
        <div><strong>${escapeHtml(moment.author ? moment.author.nickname : '岛民')}</strong><span>${relativeTime(moment.createdAt)}</span></div>
        ${moment.visibility === 'followers' ? '<span class="moment-lock">仅粉丝</span>' : ''}
      </div>
      ${moment.content ? `<p class="moment-content">${escapeHtml(moment.content)}</p>` : ''}
      ${moment.image ? `<button class="moment-image" type="button" data-moment-image="${escapeHtml(moment.image)}"><img src="${escapeHtml(moment.image)}" alt="" loading="lazy"></button>` : ''}
      <div class="moment-actions">
        <button class="${moment.liked ? 'is-liked' : ''}" type="button" data-moment-like="${moment.id}">${icon('heart')} ${moment.likeCount}</button>
        <span>${icon('send')} ${moment.commentCount}</span>
        ${moment.canDelete ? `<button class="delete-fx" type="button" data-moment-delete="${moment.id}" aria-label="撤回动态" title="撤回">${icon('trash')}</button>` : ''}
      </div>
      ${
        moment.comments && moment.comments.length
          ? `<div class="moment-comments">${moment.comments.slice(-4).map((comment) => `<p><strong>${escapeHtml(comment.author ? comment.author.nickname : '岛民')}</strong>${escapeHtml(comment.content)}</p>`).join('')}</div>`
          : ''
      }
      <form class="moment-comment-form" data-moment-comment="${moment.id}">
        <input class="input" name="content" maxlength="500" placeholder="说点什么…" required>
        <button class="btn btn--ghost btn--small" type="submit">发送</button>
      </form>
    </article>`;
}

export async function renderMoments(root) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container container--narrow">${loadingBlock('正在打开动态…')}</div>`;
  let data;
  try {
    data = await api('/api/moments');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('动态暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head mobile-page-head">
        <div><span class="eyebrow">Island feed</span><h1>动态</h1></div>
        <div class="page-head__side"><button class="icon-btn" type="button" data-moments-refresh aria-label="刷新动态">${icon('refresh')}</button></div>
      </div>
      <section class="moment-compose">
        <form data-moment-form>
          <textarea class="textarea" name="content" maxlength="2000" rows="3" placeholder="写下此刻的想法…"></textarea>
          <div class="moment-compose__row">
            <label class="compose-add" aria-label="添加图片">${icon('plus')}<input type="file" name="image" accept="image/jpeg,image/png,image/webp" hidden></label>
            <select class="select" name="visibility"><option value="public">所有人可见</option><option value="followers">仅粉丝可见</option></select>
            <button class="btn btn--cinnabar btn--small" type="submit">发布动态</button>
          </div>
          <div class="form-error" hidden></div>
        </form>
      </section>
      <div class="moment-list">
        ${data.moments.length ? data.moments.map(renderMoment).join('') : emptyBlock('还没有动态', '发布第一条动态吧。')}
      </div>
    </div>`;

  const form = root.querySelector('[data-moment-form]');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '发布中…');
    try {
      const file = form.image.files[0];
      const body = { content: form.content.value.trim(), visibility: form.visibility.value };
      if (file) body.image = await fileToDataUrl(file);
      await api('/api/moments', { method: 'POST', body });
      toast('动态已发布。', 'success');
      await renderMoments(root);
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });

  root.querySelector('[data-moments-refresh]')?.addEventListener('click', () => renderMoments(root));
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
        await renderMoments(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-moment-like]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api(`/api/moments/${button.dataset.momentLike}/like`, { method: 'POST' });
        await renderMoments(root);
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
        await renderMoments(root);
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
  root.querySelectorAll('[data-moment-image]').forEach((button) => {
    button.addEventListener('click', () => lightbox(button.dataset.momentImage));
  });
}
