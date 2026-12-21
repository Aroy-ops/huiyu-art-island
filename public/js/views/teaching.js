import { api } from '../api.js';
import { state, canView, canCommunity } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  formatDate,
  relativeTime,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  lightbox,
  openModal,
  fileToDataUrl,
  onboardingLockHtml,
} from '../ui.js';

function teachingCard(item) {
  return `
    <article class="teaching-card">
      <button class="teaching-card__image" type="button" data-teaching-open="${escapeHtml(item.id)}">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">
      </button>
      <div class="teaching-card__body">
        <div class="teaching-card__head">
          <h3>${escapeHtml(item.title)}</h3>
          <span>${item.commentCount} 条评语</span>
        </div>
        <p>${escapeHtml(item.description || '作者没有写具体想请教的问题。')}</p>
        <div class="teaching-card__foot">
          <a href="#/u/${escapeHtml(item.author.id)}">${avatarHtml(item.author, 'avatar--sm')}<span>${escapeHtml(item.author.nickname)}</span></a>
          <span>${relativeTime(item.createdAt)}</span>
        </div>
      </div>
    </article>`;
}

function openUpload(onDone) {
  openModal({
    title: '上传习作',
    subtitle: '把画和想请教的问题交给老师。',
    body: `
      <form class="wish-form" data-teaching-form>
        <div class="field"><label for="teaching-title">习作名 <span class="req">*</span></label><input class="input" id="teaching-title" name="title" maxlength="80" required></div>
        <div class="field"><label>习作图片 <span class="req">*</span></label><label class="upload-plus" title="上传习作图片"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp" required><span class="upload-plus__name"></span></label></div>
        <div class="field"><label for="teaching-desc">想请教什么 <span class="faint">（选填）</span></label><textarea class="textarea" id="teaching-desc" name="description" maxlength="1000" placeholder="结构、光影、人体、配色……哪里最想被指出问题？"></textarea></div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">提交给老师</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-teaching-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const file = form.file.files[0];
        if (!file) return;
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '上传中…');
        try {
          const image = await fileToDataUrl(file);
          await api('/api/teachings', {
            method: 'POST',
            body: { image, title: form.title.value.trim(), description: form.description.value.trim() },
          });
          close();
          toast('习作已提交。', 'success');
          await onDone();
        } catch (error) {
          form.querySelector('.form-error').textContent = error.message;
          form.querySelector('.form-error').hidden = false;
          setBusy(button, false);
        }
      });
    },
  });
}

async function openTeaching(id, onDone) {
  try {
    const data = await api(`/api/teachings/${encodeURIComponent(id)}`);
    const item = data.teaching;
    const canTeach = data.canTeach;
    openModal({
      title: item.title,
      subtitle: `${item.author.nickname} · ${formatDate(item.createdAt)}`,
      wide: true,
      body: `
        <div class="teaching-detail">
          <button class="teaching-detail__image" type="button" data-teaching-image="${escapeHtml(item.image)}"><img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}"></button>
          <p class="teaching-detail__desc">${escapeHtml(item.description || '作者没有写具体想请教的问题。')}</p>
          <div class="teaching-comments">
            <h4>老师评语</h4>
            ${
              item.comments.length
                ? item.comments
                    .map(
                      (comment) => `<div class="teaching-comment">${avatarHtml(comment.author, 'avatar--sm')}<div><strong>${escapeHtml(comment.author.nickname)} <span class="role-badge role-badge--teacher">教师</span></strong><p>${escapeHtml(comment.text)}</p><time>${relativeTime(comment.createdAt)}</time></div></div>`,
                    )
                    .join('')
                : '<p class="faint" style="font-size:12px">还没有老师留下评语。</p>'
            }
            ${
              canTeach
                ? `<form class="wish-form teaching-reply" data-teaching-reply><div class="field"><label for="teaching-reply-text">写下评语和建议</label><textarea class="textarea" id="teaching-reply-text" name="text" maxlength="1000" required placeholder="指出问题，也给出可以怎么改的建议。"></textarea></div><div class="form-error" hidden></div><button class="btn btn--cinnabar btn--small" type="submit">发送评语</button></form>`
                : '<p class="teaching-note">只有教师和屿主可以回复教学区。</p>'
            }
          </div>
        </div>`,
      onMount(modal) {
        modal.querySelector('[data-teaching-image]')?.addEventListener('click', (event) => {
          lightbox(event.currentTarget.dataset.teachingImage);
        });
        const form = modal.querySelector('[data-teaching-reply]');
        if (form) {
          form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const button = form.querySelector('button[type="submit"]');
            setBusy(button, true, '发送中…');
            try {
              await api(`/api/teachings/${encodeURIComponent(id)}/comments`, {
                method: 'POST',
                body: { text: form.text.value.trim() },
              });
              toast('评语已发送。', 'success');
              modal.querySelector('.modal-close').click();
              await openTeaching(id, onDone);
            } catch (error) {
              form.querySelector('.form-error').textContent = error.message;
              form.querySelector('.form-error').hidden = false;
              setBusy(button, false);
            }
          });
        }
      },
    });
  } catch (error) {
    toast(error.message, 'error');
  }
}

export async function renderTeaching(root) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开教学区…')}</div>`;
  let data;
  try {
    data = await api('/api/teachings');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('教学区暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Teaching atelier</span>
          <h1>教学区</h1>
          <p>学生把习作放上来，老师只指出问题、给建议；普通岛民可以看，但不能回复。</p>
        </div>
        <div class="page-head__side">${canCommunity() ? `<button class="btn btn--cinnabar" type="button" data-upload-teaching>上传习作</button>` : '<span class="faint" style="font-size:11px">完成 4 天打卡后可以提交习作</span>'}</div>
      </div>
      <div class="teaching-grid">
        ${data.teachings.length ? data.teachings.map(teachingCard).join('') : emptyBlock('还没有习作', canCommunity() ? '把第一张想请教的作品放上来吧。' : '完成 4 天打卡后可以提交习作。')}
      </div>
    </div>`;
  root.querySelector('[data-upload-teaching]')?.addEventListener('click', () => openUpload(() => renderTeaching(root)));
  root.querySelectorAll('[data-teaching-open]').forEach((button) => {
    button.addEventListener('click', () => openTeaching(button.dataset.teachingOpen, () => renderTeaching(root)));
  });
}
