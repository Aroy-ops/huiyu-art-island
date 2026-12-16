import { api } from '../api.js';
import { state, canFull } from '../store.js';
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
  onboardingLockHtml,
} from '../ui.js';

const TYPES = [
  { key: 'article', label: '文章', hint: '写下经验、教程或一段认真整理的文字。' },
  { key: 'video', label: '视频', hint: '贴一个可公开访问的视频链接。' },
  { key: 'brush', label: '笔刷', hint: '贴一个笔刷下载链接，可附预览图。' },
  { key: 'app', label: '安装包', hint: '贴一个安装包下载链接（APK、压缩包或 App 安装地址）。' },
];

function typeLabel(type) {
  return TYPES.find((item) => item.key === type)?.label || type;
}

function statusText(status) {
  return status === 'approved' ? '已公开' : status === 'pending' ? '待审核' : '已驳回';
}

function bestowalCard(item) {
  return `
    <article class="bestowal-card">
      ${
        item.cover
          ? `<div class="bestowal-cover"><img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)}" loading="lazy"></div>`
          : `<div class="bestowal-cover bestowal-cover--text">${icon(item.type === 'article' ? 'book' : item.type === 'video' ? 'spark' : item.type === 'app' ? 'phone' : 'palette')}</div>`
      }
      <div class="bestowal-body">
        <div class="bestowal-meta">
          <span class="bestowal-type">${typeLabel(item.type)}</span>
          ${item.status !== 'approved' ? `<span class="bestowal-status is-${item.status}">${statusText(item.status)}</span>` : ''}
          <span>${relativeTime(item.createdAt)}</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.description || '没有附加介绍。')}</p>
        <div class="bestowal-foot">
          <span>${item.author ? escapeHtml(item.author.nickname) : '岛民'}</span>
          ${
            item.type === 'article'
              ? `<button class="btn btn--ghost btn--small" type="button" data-read-bestowal="${item.id}">阅读</button>`
              : `<a class="btn btn--ghost btn--small" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${item.type === 'video' ? '观看视频' : item.type === 'app' ? '下载安装包' : '下载笔刷'}</a>`
          }
        </div>
      </div>
    </article>`;
}

function openUpload(onDone) {
  openModal({
    title: '上传馈赠',
    subtitle: '文章、视频、绘画笔刷或安装包。完成十日淬炼后上传，所有馈赠都要审核后才会公开。',
    wide: true,
    body: `
      <form class="wish-form bestowal-form" data-bestowal-form>
        <div class="field">
          <label>类型</label>
          <div class="bestowal-type-choice">
            ${TYPES.map((item) => `<label><input type="radio" name="type" value="${item.key}" ${item.key === 'article' ? 'checked' : ''}>${item.label}</label>`).join('')}
          </div>
        </div>
        <div class="field"><label for="bestowal-title">标题 <span class="req">*</span></label><input class="input" id="bestowal-title" name="title" maxlength="100" required></div>
        <div class="field"><label for="bestowal-desc">介绍 <span class="faint">（选填）</span></label><textarea class="textarea" id="bestowal-desc" name="description" maxlength="2000"></textarea></div>
        <div class="field" data-field="body"><label for="bestowal-body">文章正文 <span class="req">*</span></label><textarea class="textarea" id="bestowal-body" name="body" maxlength="30000" rows="10"></textarea></div>
        <div class="field" data-field="url" hidden><label for="bestowal-url">公开链接 <span class="req">*</span></label><input class="input" id="bestowal-url" name="url" placeholder="https://…" type="url"><span class="field-hint">视频、笔刷或安装包需要可公开访问的链接。</span></div>
        <div class="field"><label>封面 / 预览图 <span class="faint">（选填）</span></label><label class="upload-plus" title="上传封面"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="cover" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label></div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">提交审核</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-bestowal-form]');
      const sync = () => {
        const type = form.querySelector('input[name="type"]:checked').value;
        form.querySelector('[data-field="body"]').hidden = type !== 'article';
        form.querySelector('[data-field="url"]').hidden = type === 'article';
        form.body.required = type === 'article';
        form.url.required = type !== 'article';
      };
      form.querySelectorAll('input[name="type"]').forEach((radio) => radio.addEventListener('change', sync));
      sync();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '提交中…');
        try {
          const type = form.querySelector('input[name="type"]:checked').value;
          const coverFile = form.cover.files[0];
          const cover = coverFile ? await fileToDataUrl(coverFile) : '';
          await api('/api/bestowals', {
            method: 'POST',
            body: {
              type,
              title: form.title.value.trim(),
              description: form.description.value.trim(),
              body: type === 'article' ? form.body.value.trim() : '',
              url: type === 'article' ? '' : form.url.value.trim(),
              cover,
            },
          });
          close();
          toast('已提交审核，通过后会公开。', 'success');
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

function openArticle(item) {
  openModal({
    title: item.title,
    subtitle: `${item.author ? item.author.nickname : '岛民'} · ${formatDate(item.createdAt)}`,
    wide: true,
    body: `<article class="bestowal-article">${escapeHtml(item.body).replace(/\n/g, '<br>')}</article>`,
  });
}

export async function renderBestowals(root) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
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
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Bestowals</span>
          <h1>馈赠</h1>
          <p>文章、视频、绘画笔刷或安装包。完成十日淬炼后可以上传，每一份都要审核后才会公开。</p>
        </div>
        <div class="page-head__side"><button class="btn btn--cinnabar" type="button" data-new-bestowal>上传馈赠</button></div>
      </div>
      ${data.canReview ? `<div class="section-head" style="margin:8px 0 12px"><div><h2>待审核 · ${pending.length}</h2><p>通过后会出现在馈赠列表；驳回会通知上传者。</p></div></div><div class="bestowal-pending">${pending.length ? pending.map((item) => `<div class="bestowal-pending-row">${bestowalCard(item)}<div class="bestowal-pending-actions"><button class="btn btn--cinnabar btn--small" type="button" data-bestowal-review="${item.id}" data-decision="approve">通过</button><button class="btn btn--danger btn--small" type="button" data-bestowal-review="${item.id}" data-decision="reject">驳回</button></div></div>`).join('') : '<p class="faint" style="font-size:11px">没有待审核的馈赠。</p>'}</div>` : ''}
      <div class="section-head" style="margin-top:28px"><div><h2>已公开</h2><p>来自岛民的文章、视频和笔刷。</p></div></div>
      <div class="bestowal-grid">
        ${data.bestowals.filter((item) => item.status === 'approved').length ? data.bestowals.filter((item) => item.status === 'approved').map(bestowalCard).join('') : emptyBlock('还没有公开的馈赠', '上传第一份，等审核通过后会出现在这里。')}
      </div>
    </div>`;
  root.querySelector('[data-new-bestowal]')?.addEventListener('click', () => openUpload(() => renderBestowals(root)));
  root.querySelectorAll('[data-read-bestowal]').forEach((button) => {
    button.addEventListener('click', () => {
      const item = data.bestowals.find((bestowal) => bestowal.id === button.dataset.readBestowal);
      if (item) openArticle(item);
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
