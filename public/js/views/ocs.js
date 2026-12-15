import { api } from '../api.js';
import { state, navigate, canView, canFull } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  confirmDialog,
  fileToDataUrl,
  formatDate,
  onboardingLockHtml,
} from '../ui.js';

function ocCard(oc, manage = false) {
  return `
    <div class="oc-card-wrap">
      <a class="oc-card" href="#/ocs/${escapeHtml(oc.id)}">
        <div class="oc-card__image">${oc.image ? `<img src="${escapeHtml(oc.image)}" alt="${escapeHtml(oc.name)}" loading="lazy">` : `<span>${icon('user')}</span>`}</div>
        <div class="oc-card__body">
          <strong>${escapeHtml(oc.name)}</strong>
          <span>${oc.owner ? escapeHtml(oc.owner.nickname) : '岛民'}</span>
          <div class="oc-card__stats">
            <span>${icon('heart')} ${oc.likeCount || 0}</span>
            <span>${icon('send')} ${oc.commentCount || 0}</span>
            <span>${icon('book')} ${oc.favoriteCount || 0}</span>
          </div>
        </div>
      </a>
      ${
        manage
          ? `<div class="oc-card__manage">
              <a class="icon-btn" href="#/ocs/${escapeHtml(oc.id)}/edit" aria-label="修改人物" title="修改">${icon('edit')}</a>
              <button class="icon-btn" type="button" data-oc-delete="${escapeHtml(oc.id)}" aria-label="删除人物" title="删除">${icon('trash')}</button>
            </div>`
          : ''
      }
    </div>`;
}

export async function renderOcs(root, query = new URLSearchParams()) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  const tab = query.get('tab') === 'mine' ? 'mine' : 'explore';
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开人物档案…')}</div>`;
  let data;
  try {
    data = await api('/api/ocs');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('人物档案打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const mineList = data.ocs.filter((item) => item.mine);
  const otherList = data.ocs.filter((item) => !item.mine);
  const list = tab === 'mine' ? mineList : otherList;
  root.innerHTML = `
    <div class="page container ocs-page">
      <header class="mobile-appbar">
        <a href="#/" aria-label="回到首页">${icon('arrow-left')}</a>
        <h1>人物</h1>
        <a href="#/ocs/new" aria-label="新建人物" title="新建人物">${icon('plus')}</a>
      </header>
      <div class="page-head">
        <div><h1>人物</h1></div>
        <div class="page-head__side"><a class="oc-new-plus" href="#/ocs/new" aria-label="新建人物" title="新建人物">${icon('plus')}</a></div>
      </div>
      <div class="oc-tabs">
        <a class="${tab === 'explore' ? 'is-active' : ''}" href="#/ocs">欣赏人物</a>
        <a class="${tab === 'mine' ? 'is-active' : ''}" href="#/ocs?tab=mine">我的人物</a>
      </div>
      ${
        tab === 'explore'
          ? `<p class="oc-tab-note">看看岛上其他人的角色设定。</p>`
          : `<p class="oc-tab-note">管理你自己的角色设定和立绘。</p>`
      }
      <div class="oc-grid">
        ${
          list.length
            ? list.map((oc) => ocCard(oc, tab === 'mine')).join('')
            : emptyBlock(
                tab === 'mine' ? '你还没有人物' : '还没有其他人的人物',
                tab === 'mine' ? '点击右上角加号，创建第一个角色。' : '等别人先放一个角色上来吧。',
                tab === 'mine' ? `<a class="icon-btn" href="#/ocs/new" aria-label="新建人物">${icon('plus')}</a>` : '',
                'people',
              )
        }
      </div>
    </div>`;
  root.querySelectorAll('[data-oc-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const oc = data.ocs.find((item) => item.id === button.dataset.ocDelete);
      if (!oc) return;
      const ok = await confirmDialog({
        title: `删除「${oc.name}」？`,
        message: '人物设定和立绘都会删除。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/ocs/${encodeURIComponent(oc.id)}`, { method: 'DELETE' });
        toast('人物已删除。', 'success');
        await renderOcs(root, query);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

export async function renderOcDetail(root, id) {
  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开人物…')}</div>`;
  let data;
  try {
    data = await api(`/api/ocs/${encodeURIComponent(id)}`);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('这个人物不在这里', error.message, '<a class="btn btn--ghost btn--small" href="#/ocs">回到人物</a>', 'people')}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const oc = data.oc;
  root.innerHTML = `
    <div class="page container oc-detail-page">
      <header class="mobile-appbar">
        <a href="#/ocs" aria-label="回到人物">${icon('arrow-left')}</a>
        <h1>人物</h1>
        ${oc.mine ? `<a href="#/ocs/${escapeHtml(oc.id)}/edit" aria-label="修改人物">${icon('edit')}</a>` : '<span></span>'}
      </header>
      <a class="back-link" href="#/ocs">${icon('arrow-left')}回到人物</a>
      <article class="oc-detail-main">
        <div class="oc-detail-art">
          ${oc.image ? `<img src="${escapeHtml(oc.image)}" alt="${escapeHtml(oc.name)}">` : `<span>${icon('user')}</span>`}
        </div>
        <div class="oc-detail-info">
          <h1>${escapeHtml(oc.name)}</h1>
          <div class="oc-detail-owner">
            ${oc.owner ? avatarHtml(oc.owner, 'avatar--sm') : ''}
            ${oc.owner ? `<a href="#/u/${escapeHtml(oc.owner.id)}">${escapeHtml(oc.owner.nickname)}</a>` : '岛民'}
            <time>${formatDate(oc.createdAt)}</time>
          </div>
          <div class="oc-detail-setting">${escapeHtml(oc.setting).replace(/\n/g, '<br>')}</div>
          ${oc.tags && oc.tags.length ? `<div class="oc-tags">${oc.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
          <div class="oc-detail-actions">
            <button class="oc-action ${oc.liked ? 'is-active' : ''}" type="button" data-oc-like>${icon('heart')}<span data-oc-like-count>${oc.likeCount || 0}</span></button>
            <button class="oc-action ${oc.favorited ? 'is-active' : ''}" type="button" data-oc-favorite>${icon('book')}<span data-oc-favorite-count>${oc.favoriteCount || 0}</span></button>
            <span class="oc-action">${icon('send')}<span>${oc.commentCount || 0}</span></span>
            ${oc.canDelete ? `<button class="link-btn oc-delete" type="button" data-oc-delete>删除</button>` : ''}
          </div>
        </div>
      </article>
      <section class="oc-comments">
        <div class="comment-heading"><div><h2>评论 <span>${oc.commentCount || 0}</span></h2></div></div>
        <form class="oc-comment-form" data-oc-comment-form>
          <textarea class="textarea" name="content" maxlength="1000" rows="2" placeholder="说点什么…" required></textarea>
          <button class="btn btn--cinnabar btn--small" type="submit">发送</button>
        </form>
        <div class="comment-list">
          ${(oc.comments || []).length
            ? oc.comments.map((comment) => `<div class="comment-item"><div class="comment-main"><div class="comment-head"><strong class="comment-name">${escapeHtml(comment.author ? comment.author.nickname : '岛民')}</strong><span class="comment-time">${formatDate(comment.createdAt, true)}</span></div><p class="comment-content">${escapeHtml(comment.content)}</p></div></div>`).join('')
            : emptyBlock('还没有评论', '做第一个留下感想的人。', '', 'people')}
        </div>
      </section>
    </div>`;

  const like = root.querySelector('[data-oc-like]');
  like?.addEventListener('click', async () => {
    try {
      const result = await api(`/api/ocs/${encodeURIComponent(oc.id)}/like`, { method: 'POST' });
      oc.liked = result.oc.liked;
      oc.likeCount = result.oc.likeCount;
      like.classList.toggle('is-active', oc.liked);
      root.querySelector('[data-oc-like-count]').textContent = oc.likeCount;
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  const favorite = root.querySelector('[data-oc-favorite]');
  favorite?.addEventListener('click', async () => {
    try {
      const result = await api(`/api/ocs/${encodeURIComponent(oc.id)}/favorite`, { method: 'POST' });
      oc.favorited = result.oc.favorited;
      oc.favoriteCount = result.oc.favoriteCount;
      favorite.classList.toggle('is-active', oc.favorited);
      root.querySelector('[data-oc-favorite-count]').textContent = oc.favoriteCount;
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  const form = root.querySelector('[data-oc-comment-form]');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      await api(`/api/ocs/${encodeURIComponent(oc.id)}/comments`, {
        method: 'POST',
        body: { content: form.content.value.trim() },
      });
      toast('评论已发表。', 'success');
      await renderOcDetail(root, oc.id);
    } catch (error) {
      toast(error.message, 'error');
      setBusy(button, false);
    }
  });
  root.querySelector('[data-oc-delete]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `删除「${oc.name}」？`, message: '人物设定和立绘都会删除。', confirmText: '删除', danger: true });
    if (!ok) return;
    try {
      await api(`/api/ocs/${encodeURIComponent(oc.id)}`, { method: 'DELETE' });
      toast('人物已删除。', 'success');
      navigate('/ocs');
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

export async function renderOcEditor(root, id = null) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  let oc = null;
  if (id) {
    root.innerHTML = `<div class="page container">${loadingBlock('正在打开人物…')}</div>`;
    try {
      const data = await api(`/api/ocs/${encodeURIComponent(id)}`);
      oc = data.oc;
      if (!oc.mine && state.me?.role !== 'admin') {
        navigate('/ocs');
        return;
      }
    } catch (error) {
      root.innerHTML = `<div class="page container">${emptyBlock('这个人物不在这里', error.message, '<a class="btn btn--ghost btn--small" href="#/ocs">回到人物</a>', 'people')}</div>`;
      return;
    }
  }
  const editing = Boolean(oc);
  root.innerHTML = `
    <div class="page container ocs-page">
      <header class="mobile-appbar">
        <a href="#/ocs" aria-label="回到人物">${icon('arrow-left')}</a>
        <h1>${editing ? '修改人物' : '新建人物'}</h1>
        <span></span>
      </header>
      <a class="back-link" href="#/ocs">${icon('arrow-left')}回到人物</a>
      <div class="oc-editor">
        <form data-oc-form>
          <div class="field"><label for="oc-name">人物名 <span class="req">*</span></label><input class="input" id="oc-name" name="name" maxlength="40" value="${editing ? escapeHtml(oc.name) : ''}" required></div>
          <div class="field"><label>人物立绘 <span class="faint">（选填）</span></label><label class="upload-plus" title="上传人物立绘"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label>${editing && oc.image ? `<img class="oc-editor__current" src="${escapeHtml(oc.image)}" alt="">` : ''}</div>
          <div class="field"><label for="oc-setting">人物设定 <span class="req">*</span></label><textarea class="textarea" id="oc-setting" name="setting" rows="12" maxlength="5000" required>${editing ? escapeHtml(oc.setting) : ''}</textarea></div>
          <div class="field"><label for="oc-tags">标签 <span class="faint">（逗号分隔）</span></label><input class="input" id="oc-tags" name="tags" maxlength="120" value="${editing ? escapeHtml((oc.tags || []).join('，')) : ''}"></div>
          <div class="form-error" hidden></div>
          <div class="form-actions"><button class="btn btn--cinnabar" type="submit">${editing ? '保存' : '创建人物'}</button></div>
        </form>
      </div>
    </div>`;
  const form = root.querySelector('[data-oc-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
      const file = form.image.files[0];
      const body = {
        name: form.name.value.trim(),
        setting: form.setting.value.trim(),
        tags: form.tags.value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
      };
      if (file) body.image = await fileToDataUrl(file);
      const result = editing
        ? await api(`/api/ocs/${encodeURIComponent(oc.id)}`, { method: 'PATCH', body })
        : await api('/api/ocs', { method: 'POST', body });
      toast(editing ? '人物设定已保存。' : '人物已创建。', 'success');
      navigate(`/ocs/${encodeURIComponent(result.oc.id)}`);
    } catch (error) {
      const box = form.querySelector('.form-error');
      box.textContent = error.message;
      box.hidden = false;
      setBusy(button, false);
    }
  });
}
