import { api } from '../api.js';
import { state, navigate } from '../store.js';
import { commentsHtml, initComments } from './work.js';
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
  openModal,
  confirmDialog,
  promptDialog,
  fileToDataUrl,
  fileToRawDataUrl,
  onboardingLockHtml,
} from '../ui.js';

const TYPES = [
  { key: 'article', label: '文章', hint: '写下经验、教程或一段认真整理的文字。' },
  { key: 'link', label: '链接', hint: '填写一个可以打开的外部链接（http/https）。' },
  { key: 'video', label: '视频', hint: '直接上传 MP4 / WebM 视频，最大 50MB。' },
  { key: 'brush', label: '笔刷', hint: '贴一个笔刷下载链接，可附预览图。' },
  { key: 'app', label: '安装包', hint: '贴一个安装包下载链接（APK、压缩包或 App 安装地址）。' },
];

function canUseBestowals() {
  if (!state.me) return false;
  if (state.me.role === 'admin' || state.me.isNpc) return true;
  if (state.onboarding && state.onboarding.pardoned) return true;
  return Boolean(state.onboarding && (state.onboarding.approved || 0) >= 2);
}

function bestowalLockHtml() {
  return `<div class="page container container--narrow">
    <div class="onboarding-lock">
      <span class="onboarding-lock__seal">${icon('lock')}</span>
      <h2>馈赠还锁着</h2>
      <p>完成 2 天审核通过的打卡后解锁，可以上传文章、链接、视频、笔刷和安装包。</p>
      <a class="btn btn--cinnabar" href="#/studio">去完成今日打卡 ${icon('arrow-right')}</a>
    </div>
  </div>`;
}

function typeLabel(type) {
  return TYPES.find((item) => item.key === type)?.label || type;
}

function statusText(status) {
  return status === 'approved' ? '已公开' : status === 'pending' ? '待审核' : '已驳回';
}

function bestowalCard(item) {
  return `
    <div class="bestowal-row">
      <a class="bestowal-row__main" href="#/bestowals/${escapeHtml(item.id)}">
        <strong>${escapeHtml(item.title)}</strong>
        <span>${typeLabel(item.type)} · ${item.author ? escapeHtml(item.author.nickname) : '岛民'} · ${relativeTime(item.createdAt)}</span>
      </a>
      <div class="bestowal-row__actions">
        ${item.status !== 'approved' ? `<span class="bestowal-status is-${item.status}">${statusText(item.status)}</span>` : ''}
        ${item.canEdit ? `<button class="icon-btn" type="button" data-edit-bestowal="${item.id}" aria-label="修改馈赠" title="修改">${icon('edit')}</button>` : ''}
        ${item.canDelete ? `<button class="icon-btn delete-fx" type="button" data-delete-bestowal="${item.id}" aria-label="删除馈赠" title="删除">${icon('trash')}</button>` : ''}
        <a class="icon-btn" href="#/bestowals/${escapeHtml(item.id)}" aria-label="查看详情" title="查看详情">${icon('arrow-right')}</a>
      </div>
    </div>`;
}

function openUpload(onDone, existing = null) {
  const editing = Boolean(existing);
  const autoApproved = Boolean(state.me && ['admin', 'chancellor'].includes(state.me.role));
  const existingVideo = editing && existing.type === 'video' ? existing.video || '' : '';
  const legacyVideo = editing && existing.type === 'video' && !existing.video && Boolean(existing.url);
  openModal({
    title: editing ? '修改馈赠' : '上传馈赠',
    subtitle: editing
      ? autoApproved
        ? '修改后立即公开，不需要重新审核。作品、打卡等数据不会受到影响。'
        : '修改后需要重新审核。作品、打卡等数据不会受到影响。'
      : autoApproved
        ? '选一个类型，发布后立即公开，不需要审核。'
        : '选一个类型，填入内容提交审核。通过后所有岛民都能看到。',
    wide: true,
    body: `
      <form class="wish-form bestowal-form" data-bestowal-form>
        <div class="bestowal-form__section">
          <div class="field">
            <span class="field-label">类型 <span class="req">*</span></span>
            <div class="bestowal-type-choice">
              ${TYPES.map((item) => `<label><input type="radio" name="type" value="${item.key}" ${item.key === (editing ? existing.type : 'article') ? 'checked' : ''}><span>${item.label}</span></label>`).join('')}
            </div>
            <p class="field-hint" data-bestowal-type-hint></p>
          </div>
          <div class="field">
            <label for="bestowal-title">标题 <span class="req">*</span></label>
            <input class="input" id="bestowal-title" name="title" maxlength="100" value="${editing ? escapeHtml(existing.title) : ''}" placeholder="给这份馈赠起个名字" required>
          </div>
          <div class="field">
            <label for="bestowal-desc">介绍 <span class="faint">（选填）</span></label>
            <textarea class="textarea" id="bestowal-desc" name="description" maxlength="2000" rows="3" placeholder="简单说说这是什么、适合谁…">${editing ? escapeHtml(existing.description || '') : ''}</textarea>
          </div>
        </div>
        <div class="bestowal-form__section">
          <div class="field" data-field="body">
            <label for="bestowal-body">文章正文 <span class="req">*</span></label>
            <textarea class="textarea" id="bestowal-body" name="body" maxlength="30000" rows="8" placeholder="写下你想分享的内容…">${editing ? escapeHtml(existing.body || '') : ''}</textarea>
          </div>
          <div class="field" data-field="url" hidden>
            <label for="bestowal-url" data-bestowal-url-label>跳转链接 <span class="req">*</span></label>
            <input class="input" id="bestowal-url" name="url" placeholder="https://…" type="url" value="${editing ? escapeHtml(existing.url || '') : ''}">
            <span class="field-hint" data-bestowal-url-hint></span>
          </div>
          <div class="field" data-field="video" hidden>
            <label>上传视频 <span class="req">*</span></label>
            <label class="bestowal-video-drop">
              <span class="bestowal-video-drop__icon">${icon('upload')}</span>
              <span class="bestowal-video-drop__main"><strong>选择视频文件</strong><small>MP4 / WebM，最大 50MB</small></span>
              <input type="file" name="video" accept="video/mp4,video/webm">
            </label>
            <p class="bestowal-video-name" data-bestowal-video-name>${existingVideo ? `当前视频：${escapeHtml(existingVideo.split('/').pop())}` : legacyVideo ? '当前保留旧版视频链接，可选择新视频替换。' : ''}</p>
            <p class="field-hint">直接上传视频文件，不需要填写公开链接。${existingVideo ? '重新选择会替换当前视频。' : ''}</p>
          </div>
        </div>
        <div class="field bestowal-cover-field">
          <label class="field-label">封面 / 预览图 <span class="faint">（选填）</span></label>
          <label class="upload-plus bestowal-cover-upload" title="上传封面">
            <span class="upload-plus__icon">${icon('plus')}</span>
            <input type="file" name="cover" accept="image/jpeg,image/png,image/webp">
            <span class="upload-plus__name">${editing && existing.cover ? '更换封面图片' : '选择封面图片'}</span>
          </label>
        </div>
        <div class="form-error" hidden></div>
        <div class="form-actions bestowal-form__actions">
          <button class="btn btn--cinnabar" type="submit">${autoApproved ? (editing ? '保存并公开' : '发布馈赠') : editing ? '保存并重新审核' : '提交审核'}</button>
          <span class="field-hint">${autoApproved ? (editing ? '修改后立即公开' : '发布后立即公开，不需要审核') : editing ? '修改后会重新进入审核' : '所有馈赠审核通过后才会公开'}</span>
        </div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-bestowal-form]');
      const typeHint = form.querySelector('[data-bestowal-type-hint]');
      const urlLabel = form.querySelector('[data-bestowal-url-label]');
      const urlHint = form.querySelector('[data-bestowal-url-hint]');
      const videoInput = form.querySelector('input[name="video"]');
      const videoName = form.querySelector('[data-bestowal-video-name]');
      const selectedType = () => form.querySelector('input[name="type"]:checked').value;
      const sync = () => {
        const type = selectedType();
        form.querySelector('[data-field="body"]').hidden = type !== 'article';
        form.querySelector('[data-field="url"]').hidden = !['link', 'brush', 'app'].includes(type);
        form.querySelector('[data-field="video"]').hidden = type !== 'video';
        form.body.required = type === 'article';
        form.url.required = ['link', 'brush', 'app'].includes(type);
        const hint = TYPES.find((item) => item.key === type)?.hint || '';
        if (typeHint) typeHint.textContent = hint;
        if (urlLabel) urlLabel.firstChild.textContent = type === 'link' ? '跳转链接 ' : type === 'brush' ? '笔刷下载链接 ' : type === 'app' ? '安装包下载链接 ' : '链接 ';
        if (urlHint) {
          urlHint.textContent = type === 'link'
            ? '填写 http/https 链接，用户点击「打开链接」即可跳转。'
            : type === 'brush'
              ? '填写可直接下载笔刷的 http/https 链接。'
              : '填写安装包下载地址（APK、压缩包或 App 安装地址）。';
        }
        const file = videoInput.files?.[0];
        if (videoName && file) videoName.textContent = `已选择：${file.name}`;
        else if (videoName && type === 'video' && !existingVideo && !legacyVideo) videoName.textContent = '';
      };
      form.querySelectorAll('input[name="type"]').forEach((radio) => radio.addEventListener('change', sync));
      videoInput.addEventListener('change', sync);
      sync();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const type = selectedType();
        const videoFile = videoInput.files?.[0] || null;
        if (type === 'video' && !videoFile && !existingVideo && !legacyVideo) {
          const box = form.querySelector('.form-error');
          box.textContent = '请选择要上传的视频文件。';
          box.hidden = false;
          return;
        }
        if (videoFile && videoFile.size > 50 * 1024 * 1024) {
          const box = form.querySelector('.form-error');
          box.textContent = '视频不能超过 50MB。';
          box.hidden = false;
          return;
        }
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '提交中…');
        try {
          const coverFile = form.cover.files[0];
          const cover = coverFile ? await fileToDataUrl(coverFile) : '';
          const video = type === 'video' && videoFile ? await fileToRawDataUrl(videoFile) : '';
          const payload = {
            type,
            title: form.title.value.trim(),
            description: form.description.value.trim(),
            body: type === 'article' ? form.body.value.trim() : '',
            url: ['link', 'brush', 'app'].includes(type) ? form.url.value.trim() : '',
            cover,
          };
          if (video) payload.video = video;
          if (editing) {
            await api(`/api/bestowals/${encodeURIComponent(existing.id)}`, {
              method: 'PATCH',
              body: payload,
            });
          } else {
            await api('/api/bestowals', { method: 'POST', body: payload });
          }
          close();
          toast(autoApproved ? '已发布并公开。' : '已提交审核，通过后会公开。', 'success');
          await onDone();
        } catch (error) {
          const box = form.querySelector('.form-error');
          box.textContent = error.message;
          box.hidden = false;
          setBusy(button, false);
        }
      });
    },
  });
}

export async function renderBestowalDetail(root, id) {
  if (!state.me) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: true })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开馈赠…')}</div>`;
  let data;
  let commentData = { comments: [], total: 0, sort: 'hot' };
  try {
    data = await api(`/api/bestowals/${encodeURIComponent(id)}`);
    if (data.bestowal.status === 'approved') {
      commentData = await api(`/api/bestowals/${encodeURIComponent(id)}/comments?sort=hot`).catch(() => commentData);
    }
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('这份馈赠打不开', error.message, '<a class="btn btn--ghost btn--small" href="#/bestowals">回到馈赠</a>')}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const item = data.bestowal;
  const videoBlock =
    item.type === 'video' && item.video
      ? `<div class="bestowal-detail-video-wrap"><video class="bestowal-detail-video" src="${escapeHtml(item.video)}"${item.cover ? ` poster="${escapeHtml(item.cover)}"` : ''} controls playsinline preload="metadata"></video></div>`
      : '';
  const action =
    item.type === 'article'
      ? ''
      : item.type === 'video' && item.video
        ? `<a class="btn btn--ghost btn--small" href="${escapeHtml(item.video)}" target="_blank" rel="noopener noreferrer">新窗口打开视频</a>`
        : `<a class="btn btn--cinnabar btn--small" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${item.type === 'video' ? '观看视频' : item.type === 'link' ? '打开链接' : item.type === 'app' ? '下载安装包' : '下载笔刷'}</a>`;
  root.innerHTML = `
    <div class="page container bestowal-detail-page">
      <a class="back-link" href="#/bestowals">${icon('arrow-left')}回到馈赠</a>
      <div class="bestowal-detail-head">
        <span class="bestowal-type">${typeLabel(item.type)}</span>
        ${item.status !== 'approved' ? `<span class="bestowal-status is-${item.status}">${statusText(item.status)}</span>` : ''}
        <h1>${escapeHtml(item.title)}</h1>
        <p>${item.author ? escapeHtml(item.author.nickname) : '岛民'} · ${formatDate(item.createdAt)}</p>
      </div>
      ${item.cover ? `<div class="bestowal-detail-cover"><img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)}"></div>` : ''}
      ${item.description ? `<p class="bestowal-detail-desc">${escapeHtml(item.description)}</p>` : ''}
      ${videoBlock}
      ${item.body ? `<article class="bestowal-article">${escapeHtml(item.body).replace(/\n/g, '<br>')}</article>` : ''}
      <div class="bestowal-detail-actions">
        ${action}
        ${item.canEdit ? `<button class="btn btn--ghost btn--small" type="button" data-edit-bestowal="${escapeHtml(item.id)}">${icon('edit')}修改</button>` : ''}
        ${item.canDelete ? `<button class="btn btn--danger btn--small" type="button" data-delete-bestowal="${escapeHtml(item.id)}">${icon('trash')}删除</button>` : ''}
      </div>
      ${item.status === 'approved' ? commentsHtml(commentData.comments || [], commentData.total || 0, commentData.sort || 'hot', { id: item.id, kind: 'bestowal' }) : ''}
    </div>`;
  if (item.status === 'approved') initComments(root, { id: item.id, kind: 'bestowal' }, commentData);
  root.querySelector('[data-edit-bestowal]')?.addEventListener('click', () => {
    openUpload(() => renderBestowalDetail(root, id), item);
  });
  root.querySelector('[data-delete-bestowal]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: `删除《${item.title}》？`,
      message: '删除后无法恢复。',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/bestowals/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      toast('馈赠已删除。', 'success');
      navigate('/bestowals');
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

export async function renderBestowals(root) {
  if (!state.me) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: true })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在整理馈赠…')}</div>`;
  let data;
  try {
    data = await api('/api/bestowals');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('馈赠暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const pending = data.bestowals.filter((item) => item.status === 'pending' && data.canReview);
  const mine = data.bestowals.filter((item) => item.mine && item.status !== 'approved');
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Bestowals</span>
          <h1>馈赠</h1>
          <p>文章、链接、视频、绘画笔刷或安装包。无需打卡即可查看；完成 2 天审核打卡后可以上传。普通岛民的馈赠需要审核，屿主和宰相发布或修改的馈赠直接公开。</p>
        </div>
        <div class="page-head__side">${data.canUpload ? '<button class="btn btn--cinnabar" type="button" data-new-bestowal>上传馈赠</button>' : '<span class="faint" style="font-size:11px">完成 2 天打卡后可以上传</span>'}</div>
      </div>
      ${data.canReview ? `<div class="section-head" style="margin:8px 0 12px"><div><h2>待审核 · ${pending.length}</h2><p>通过后会出现在馈赠列表；驳回会通知上传者。</p></div></div><div class="bestowal-pending">${pending.length ? pending.map((item) => `<div class="bestowal-pending-row">${bestowalCard(item)}<div class="bestowal-pending-actions"><button class="btn btn--cinnabar btn--small" type="button" data-bestowal-review="${item.id}" data-decision="approve">通过</button><button class="btn btn--danger btn--small" type="button" data-bestowal-review="${item.id}" data-decision="reject">驳回</button></div></div>`).join('') : '<p class="faint" style="font-size:11px">没有待审核的馈赠。</p>'}</div>` : ''}
      ${mine.length ? `<div class="section-head" style="margin:8px 0 12px"><div><h2>我的馈赠</h2><p>待审核或被驳回的内容，可以点开修改。</p></div></div><div class="bestowal-list">${mine.map(bestowalCard).join('')}</div>` : ''}
      <div class="section-head" style="margin-top:28px"><div><h2>已公开</h2><p>从标题点开查看详情。</p></div></div>
      <div class="bestowal-list">
        ${data.bestowals.filter((item) => item.status === 'approved').length ? data.bestowals.filter((item) => item.status === 'approved').map(bestowalCard).join('') : emptyBlock('还没有公开的馈赠', '上传第一份，等审核通过后会出现在这里。')}
      </div>
    </div>`;
  root.querySelector('[data-new-bestowal]')?.addEventListener('click', () => openUpload(() => renderBestowals(root)));
  root.querySelectorAll('[data-edit-bestowal]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const item = data.bestowals.find((bestowal) => bestowal.id === button.dataset.editBestowal);
      if (item) openUpload(() => renderBestowals(root), item);
    });
  });
  root.querySelectorAll('[data-delete-bestowal]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const item = data.bestowals.find((bestowal) => bestowal.id === button.dataset.deleteBestowal);
      if (!item) return;
      const ok = await confirmDialog({
        title: `删除《${item.title}》？`,
        message: '删除后无法恢复。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/bestowals/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        toast('馈赠已删除。', 'success');
        await renderBestowals(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-bestowal-review]').forEach((button) => {
    button.addEventListener('click', async () => {
      const decision = button.dataset.decision;
      let note = '';
      if (decision === 'reject') {
        note = await promptDialog({ title: '驳回原因', message: '写一句原因，上传者会收到通知。', placeholder: '例如：链接无法访问，或内容不符合社区规范。' });
        if (note === null) return;
      }
      setBusy(button, true);
      try {
        await api(`/api/bestowals/${encodeURIComponent(button.dataset.bestowalReview)}/review`, {
          method: 'POST',
          body: { decision, note },
        });
        toast(decision === 'approve' ? '已通过。' : '已驳回。', 'success');
        await renderBestowals(root);
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
}
