import { api } from '../api.js';
import { state, canCommunity, canView } from '../store.js';
import {
  icon,
  escapeHtml,
  loadingBlock,
  emptyBlock,
  formatDate,
  toast,
  openModal,
  setBusy,
  dropzoneMarkup,
  initDropzone,
  getDropzoneValue,
  onboardingLockHtml,
  confirmDialog,
} from '../ui.js';

function applyEventModal(onCreated) {
  openModal({
    title: '申请一个活动',
    subtitle: '活动通过后会出现在活动页，供所有岛民参加。',
    wide: true,
    body: `
      <div class="checkin-form">
        <div>${dropzoneMarkup({ label: '上传活动封面（选填）', hint: '建议横图，最长边 1800px' })}</div>
        <div class="checkin-aside">
          <label class="field">
            <span class="field-label">活动名 <span class="req">*</span></span>
            <input class="input" name="title" maxlength="60" placeholder="例如：冬日小画展：窗边的光">
          </label>
          <div class="field-row">
            <label class="field"><span class="field-label">开始日期 <span class="req">*</span></span><input class="input" name="startDate" type="date"></label>
            <label class="field"><span class="field-label">结束日期 <span class="req">*</span></span><input class="input" name="endDate" type="date"></label>
          </div>
          <label class="field">
            <span class="field-label">活动说明 <span class="req">*</span></span>
            <textarea class="textarea" name="description" maxlength="2000" placeholder="画什么、怎么参加、有什么约定…"></textarea>
          </label>
          <div class="form-error" data-error></div>
        </div>
      </div>`,
    footer: `
      <button class="btn btn--ghost btn--small" type="button" data-cancel>取消</button>
      <button class="btn btn--cinnabar btn--small" type="button" data-submit>${state.me && ['admin', 'chancellor'].includes(state.me.role) ? '发布活动' : '提交申请'}</button>`,
    onMount(element, close) {
      initDropzone(element.querySelector('[data-dropzone]'));
      element.querySelector('[data-cancel]').addEventListener('click', close);
      element.querySelector('[data-submit]').addEventListener('click', async () => {
        const title = element.querySelector('[name="title"]').value.trim();
        const description = element.querySelector('[name="description"]').value.trim();
        const startDate = element.querySelector('[name="startDate"]').value;
        const endDate = element.querySelector('[name="endDate"]').value;
        const cover = getDropzoneValue(element.querySelector('[data-dropzone]'));
        const error = element.querySelector('[data-error]');
        error.textContent = '';
        if (!title || description.length < 10 || !startDate || !endDate) {
          error.textContent = '请填完整活动名、日期和至少 10 个字符的说明。';
          return;
        }
        const button = element.querySelector('[data-submit]');
        setBusy(button, true, '提交中…');
        try {
          const result = await api('/api/events', {
            method: 'POST',
            body: { title, description, startDate, endDate, cover },
          });
          close();
          toast(result.event && result.event.status === 'approved' ? '活动已发布并公开。' : '活动申请已提交，等待审核。', 'success');
          onCreated(result.event);
        } catch (err) {
          error.textContent = err.message;
          setBusy(button, false);
        }
      });
    },
  });
}

export async function renderEvents(root) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在布置活动场地…')}</div>`;
  let data;
  try {
    data = await api('/api/events');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('活动页打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const canApply = state.me && canCommunity();
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Island happenings</span>
          <h1>活动</h1>
          <p>画展、主题挑战、共同创作。普通岛民申请后由审核团队通过；屿主和宰相发布的活动直接公开。</p>
        </div>
        <div class="page-head__side">
          ${
            canApply
              ? `<button class="btn btn--cinnabar btn--small" type="button" data-apply-event>${icon('plus')}申请活动</button>`
              : state.me
                ? `<span class="faint" style="font-size:11px">正式登岛后可申请活动</span>`
                : `<a class="btn btn--ghost btn--small" href="#/register">申请登岛</a>`
          }
        </div>
      </div>
      ${
        data.events.length
          ? `<div class="event-list">
              ${data.events
                .map(
                  (event) => `
                    <a class="event-card" href="#/events/${escapeHtml(event.id)}">
                      <div class="event-card__media">${event.cover ? `<img src="${escapeHtml(event.cover)}" alt="${escapeHtml(event.title)}" loading="lazy">` : `<span>${icon('spark')}</span>`}</div>
                      <div class="event-card__body">
                        <span class="event-card__date">${formatDate(event.startDate)} — ${formatDate(event.endDate)}</span>
                        <h2>${escapeHtml(event.title)}</h2>
                        <p>${escapeHtml(event.description.slice(0, 110))}${event.description.length > 110 ? '…' : ''}</p>
                        <span class="event-card__by">发起人：${escapeHtml(event.creator.nickname)}</span>
                      </div>
                    </a>`,
                )
                .join('')}
            </div>`
          : emptyBlock('活动页还是空的', '第一个活动，可能就从你的一个念头开始。')
      }
    </div>`;

  const button = root.querySelector('[data-apply-event]');
  if (button) button.addEventListener('click', () => applyEventModal(() => renderEvents(root)));
}

export async function renderEvent(root, id) {
  if (!canCommunity()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开活动…')}</div>`;
  let data;
  try {
    data = await api(`/api/events/${encodeURIComponent(id)}`);
  } catch (error) {
    root.innerHTML = `<div class="page container container--narrow">${emptyBlock('没有这个活动', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const event = data.event;
  const canDelete =
    state.me &&
    (state.me.id === event.creator.id || ['admin', 'chancellor', 'lord'].includes(state.me.role));
  const statusNote =
    event.status !== 'approved'
      ? `<div class="status-banner status-banner--${event.status === 'pending' ? 'pending' : 'rejected'}">${icon(event.status === 'pending' ? 'clock' : 'alert')}<div><strong>${event.status === 'pending' ? '活动申请正在审核' : '活动申请未通过'}</strong><span class="muted">${escapeHtml(event.reviewNote || '审核团队会尽快处理。')}</span></div></div>`
      : '';
  root.innerHTML = `
    <div class="page container container--narrow">
      <a class="back-link" href="#/events">${icon('arrow-left')}回到活动</a>
      ${statusNote}
      <div class="event-hero">
        ${event.cover ? `<img src="${escapeHtml(event.cover)}" alt="${escapeHtml(event.title)}">` : ''}
        <div class="event-hero__text">
          <span class="event-card__date">${formatDate(event.startDate)} — ${formatDate(event.endDate)}</span>
          <h1>${escapeHtml(event.title)}</h1>
          <p class="muted">发起人：${escapeHtml(event.creator.nickname)}</p>
        </div>
      </div>
      <div class="event-detail card card-pad" style="margin-top:24px">
        <p class="work-desc" style="margin-top:0">${escapeHtml(event.description)}</p>
        <div class="event-participate">
          <span>${icon('palette')}参加方式：在活动期间发布作品，并在标签里加上活动名。</span>
          <a class="btn btn--ghost btn--small" href="#/?tag=${encodeURIComponent(event.title)}">看相关作品</a>
        </div>
        ${canDelete ? `<div class="event-delete"><button class="btn btn--danger btn--small" type="button" data-delete-event>删除活动</button></div>` : ''}
      </div>
    </div>`;

  const deleteButton = root.querySelector('[data-delete-event]');
  if (deleteButton) {
    deleteButton.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: `删除活动「${event.title}」？`,
        message: '活动页和相关记录会被删除，作品不会删除。此操作不可恢复。',
        confirmText: '删除活动',
        danger: true,
      });
      if (!ok) return;
      setBusy(deleteButton, true);
      try {
        await api(`/api/events/${encodeURIComponent(event.id)}`, { method: 'DELETE' });
        toast('活动已删除。', 'success');
        window.location.hash = '#/events';
      } catch (error) {
        toast(error.message, 'error');
        setBusy(deleteButton, false);
      }
    });
  }
}
