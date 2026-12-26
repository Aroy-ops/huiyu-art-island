import { api } from '../api.js';
import { state, canView, canCommunity } from '../store.js';
import {
  icon,
  escapeHtml,
  loadingBlock,
  emptyBlock,
  toast,
  openModal,
  setBusy,
  onboardingLockHtml,
  avatarHtml,
} from '../ui.js';

function createTagModal(onCreated) {
  openModal({
    title: '建立一个标签',
    subtitle: '标签是大家共同使用的抽屉。写清楚它收什么。',
    body: `
      <label class="field">
        <span class="field-label">标签名 <span class="req">*</span></span>
        <input class="input" name="name" maxlength="24" placeholder="例如：窗边的光">
      </label>
      <label class="field" style="margin-top:14px">
        <span class="field-label">说明 <span class="faint">（选填）</span></span>
        <textarea class="textarea" name="description" maxlength="120" placeholder="这个标签适合放什么样的画？"></textarea>
      </label>
      <div class="field-error" data-error></div>`,
    footer: `
      <button class="btn btn--ghost btn--small" type="button" data-cancel>取消</button>
      <button class="btn btn--cinnabar btn--small" type="button" data-submit>建立标签</button>`,
    onMount(element, close) {
      element.querySelector('[data-cancel]').addEventListener('click', close);
      element.querySelector('[data-submit]').addEventListener('click', async () => {
        const name = element.querySelector('[name="name"]').value.trim();
        const description = element.querySelector('[name="description"]').value.trim();
        if (!name) {
          element.querySelector('[data-error]').textContent = '请填写标签名。';
          return;
        }
        const button = element.querySelector('[data-submit]');
        setBusy(button, true, '建立中…');
        try {
          const result = await api('/api/tags', { method: 'POST', body: { name, description } });
          close();
          toast(`标签「${result.tag.name}」已建立。`, 'success');
          onCreated(result.tag);
        } catch (error) {
          element.querySelector('[data-error]').textContent = error.message;
          setBusy(button, false);
        }
      });
    },
  });
}

export async function renderTags(root) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在整理标签…')}</div>`;
  let data;
  try {
    data = await api('/api/tags');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('标签柜打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const canCreate = state.me && canCommunity();
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Tag cabinet</span>
          <h1>标签</h1>
          <p>把画放进同一个抽屉。标签由岛民建立，也可以在发布作品时直接创造。</p>
        </div>
        <div class="page-head__side">
          ${
            canCreate
              ? `<button class="btn btn--cinnabar btn--small" type="button" data-create-tag>${icon('plus')}建立标签</button>`
              : state.me
                ? `<span class="faint" style="font-size:11px">正式登岛后可建立标签</span>`
                : `<a class="btn btn--ghost btn--small" href="#/register">申请登岛</a>`
          }
        </div>
      </div>
      ${
        data.tags.length
          ? `<div class="tag-directory">
              ${data.tags
                .map(
                  (tag) => `
                    <a class="tag-card" href="#/tag/${encodeURIComponent(tag.name)}">
                      <span class="tag-card__hash">#</span>
                      <div>
                        <strong>${escapeHtml(tag.name)}</strong>
                        <p>${escapeHtml(tag.description || '还没有说明。')}</p>
                      </div>
                      <b>${tag.count}</b>
                    </a>`,
                )
                .join('')}
            </div>`
          : emptyBlock('标签柜还是空的', '发布作品时输入一个新标签，它就会出现在这里。')
      }
    </div>`;

  const createButton = root.querySelector('[data-create-tag]');
  if (createButton) {
    createButton.addEventListener('click', () => {
      createTagModal(() => renderTags(root));
    });
  }
}

export async function renderTag(root, name) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开这个抽屉…')}</div>`;
  let data;
  try {
    data = await api(`/api/tags/${encodeURIComponent(name)}`);
  } catch (error) {
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock('没有这个标签', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container">
      <a class="back-link" href="#/tags">${icon('arrow-left')}回到标签</a>
      <div class="tag-hero">
        <span class="tag-hero__hash">#</span>
        <div>
          <h1>${escapeHtml(data.tag.name)}</h1>
          <p>${escapeHtml(data.tag.description || '还没有说明。')}</p>
          <span class="faint" style="font-size:11px">${data.tag.count} 幅作品${data.tag.creator ? ` · 由 ${escapeHtml(data.tag.creator.nickname)} 建立` : ''}</span>
        </div>
      </div>
      ${
        data.posts.length
          ? `<div class="gallery" style="margin-top:30px">${data.posts
              .map(
                (post) => `
                  <a class="gallery-card" href="#/work/${escapeHtml(post.id)}">
                    <div class="gallery-card__media"><img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}" loading="lazy" decoding="async"></div>
                    <div class="gallery-card__body"><h3 class="gallery-card__title">${escapeHtml(post.title)}</h3><div class="gallery-card__meta">${avatarHtml(post.author, 'avatar--sm')}<span class="gallery-card__author-name">${escapeHtml(post.author.nickname)}</span></div></div>
                  </a>`,
              )
              .join('')}</div>`
          : emptyBlock('这个标签下还没有画', '去画廊看看，或者发布一幅带有这个标签的作品。')
      }
    </div>`;
}
