import { api } from '../api.js';
import { state, canFull } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  openModal,
  confirmDialog,
  fileToDataUrl,
  onboardingLockHtml,
} from '../ui.js';

function ocCard(oc) {
  return `
    <button class="oc-card" type="button" data-oc-open="${oc.id}">
      <div class="oc-card__image">${oc.image ? `<img src="${escapeHtml(oc.image)}" alt="${escapeHtml(oc.name)}" loading="lazy">` : `<span>${icon('user')}</span>`}</div>
      <div class="oc-card__body">
        <strong>${escapeHtml(oc.name)}</strong>
        <span>${oc.owner ? escapeHtml(oc.owner.nickname) : '岛民'}</span>
      </div>
    </button>`;
}

function openEditor(oc, onDone) {
  const editing = Boolean(oc);
  openModal({
    title: editing ? '修改人物设定' : '新建人物',
    subtitle: '把你的人物设定放到岛上。',
    wide: true,
    body: `
      <form class="wish-form" data-oc-form>
        <div class="field"><label for="oc-name">人物名 <span class="req">*</span></label><input class="input" id="oc-name" name="name" maxlength="40" value="${editing ? escapeHtml(oc.name) : ''}" required></div>
        <div class="field"><label for="oc-setting">人物设定 <span class="req">*</span></label><textarea class="textarea" id="oc-setting" name="setting" rows="8" maxlength="5000" required>${editing ? escapeHtml(oc.setting) : ''}</textarea></div>
        <div class="field"><label for="oc-tags">标签 <span class="faint">（逗号分隔）</span></label><input class="input" id="oc-tags" name="tags" maxlength="120" value="${editing ? escapeHtml((oc.tags || []).join('，')) : ''}"></div>
        <div class="field"><label>人物立绘 <span class="faint">（选填）</span></label><label class="upload-plus" title="上传人物立绘"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label>${editing && oc.image ? '<span class="field-hint">不选新图会保留原图</span>' : ''}</div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">${editing ? '保存' : '创建人物'}</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-oc-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '保存中…');
        try {
          const file = form.image.files[0];
          const body = {
            name: form.name.value.trim(),
            setting: form.setting.value.trim(),
            tags: form.tags.value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean),
          };
          if (file) body.image = await fileToDataUrl(file);
          if (editing) {
            await api(`/api/ocs/${encodeURIComponent(oc.id)}`, { method: 'PATCH', body });
          } else {
            await api('/api/ocs', { method: 'POST', body });
          }
          close();
          toast(editing ? '人物设定已保存。' : '人物已创建。', 'success');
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

function openDetail(oc, onDone) {
  openModal({
    title: oc.name,
    subtitle: oc.owner ? `${oc.owner.nickname} 的人物` : '',
    wide: true,
    body: `
      <div class="oc-detail">
        ${oc.image ? `<img class="oc-detail__image" src="${escapeHtml(oc.image)}" alt="${escapeHtml(oc.name)}">` : ''}
        <div class="oc-detail__setting">${escapeHtml(oc.setting).replace(/\n/g, '<br>')}</div>
        ${oc.tags && oc.tags.length ? `<div class="oc-tags">${oc.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
        ${oc.mine || state.me?.role === 'admin' ? `<div class="form-actions"><button class="btn btn--ghost btn--small" type="button" data-oc-edit>修改</button><button class="btn btn--danger btn--small" type="button" data-oc-delete>删除</button></div>` : ''}
      </div>`,
    onMount(modal, close) {
      modal.querySelector('[data-oc-edit]')?.addEventListener('click', () => {
        close();
        openEditor(oc, onDone);
      });
      modal.querySelector('[data-oc-delete]')?.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: `删除「${oc.name}」？`, message: '人物设定和立绘都会删除。', confirmText: '删除', danger: true });
        if (!ok) return;
        try {
          await api(`/api/ocs/${encodeURIComponent(oc.id)}`, { method: 'DELETE' });
          close();
          toast('人物已删除。', 'success');
          await onDone();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    },
  });
}

export async function renderOcs(root) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开人物档案…')}</div>`;
  let data;
  try {
    data = await api('/api/ocs');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('人物档案打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div><span class="eyebrow">Character archive</span><h1>人物</h1></div>
        <div class="page-head__side"><button class="btn btn--cinnabar" type="button" data-new-oc>新建人物</button></div>
      </div>
      <div class="oc-grid">
        ${data.ocs.length ? data.ocs.map(ocCard).join('') : emptyBlock('还没有人物设定', '创建第一个属于你的角色。')}
      </div>
    </div>`;
  const done = () => renderOcs(root);
  root.querySelector('[data-new-oc]')?.addEventListener('click', () => openEditor(null, done));
  root.querySelectorAll('[data-oc-open]').forEach((button) => {
    button.addEventListener('click', () => {
      const oc = data.ocs.find((item) => item.id === button.dataset.ocOpen);
      if (oc) openDetail(oc, done);
    });
  });
}
