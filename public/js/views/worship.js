import { api } from '../api.js';
import { state, canFull, navigate } from '../store.js';
import { loadCharacterLines, mountCharacter } from '../characters.js';
import {
  icon,
  escapeHtml,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  openModal,
  onboardingLockHtml,
} from '../ui.js';

function openWorshipMessage(onDone, { unlimited = false, remaining = 0 } = {}) {
  openModal({
    title: '向屿主递话',
    subtitle: unlimited ? '你可以继续与屿主交谈。' : `今天还可以递 ${remaining} 次话。`,
    wide: true,
    body: `
      <form class="wish-form" data-worship-form>
        <div class="field"><label for="worship-text">你要说的话 <span class="req">*</span></label><textarea class="textarea" id="worship-text" name="content" maxlength="1000" rows="7" required placeholder="写下你想对屿主说的话。"></textarea></div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">递话</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-worship-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '递话中…');
        try {
          await api('/api/worship/message', {
            method: 'POST',
            body: { content: form.content.value.trim() },
          });
          close();
          toast('话已经递到屿主那里。', 'success');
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

export async function renderWorship(root) {
  if (!canFull()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在准备朝拜…')}</div>`;
  let data;
  let characters;
  try {
    [data, characters] = await Promise.all([api('/api/worship'), loadCharacterLines()]);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('朝拜暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const isOwner = state.me && state.me.role === 'admin';
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Audience with the tyrant</span>
          <h1>朝拜</h1>
        </div>
        <div class="page-head__side">${
          data.unlimited
            ? '<span class="role-badge">无限递话</span>'
            : data.usedToday
              ? '<span class="role-badge">今日 3 / 3</span>'
              : `<span class="role-badge">今日 ${data.usedCount || 0} / 3</span>`
        }</div>
      </div>
      <section class="worship-stage">
        <div class="worship-figure" data-character="tyrant" data-worship-click>
          <img src="/tyrant.webp?v=3" alt="屿主" loading="lazy" decoding="async">
        </div>
        <div class="worship-copy">
          <span class="eyebrow">The tyrant</span>
          <h2>屿主</h2>
          <div class="worship-counter"><b data-worship-count>0</b> / 5</div>
          <p class="worship-hint">${
            isOwner
              ? '你是屿主本人。'
              : data.unlimited
                ? '封臣与宰相可以无限递话。'
                : data.usedToday
                  ? '今天的话已经递满了，明天再来。'
                  : `今天还可以递 ${3 - (data.usedCount || 0)} 次。点击 5 次进入与屿主的私信。`
          }</p>
        </div>
      </section>
    </div>`;
  const figure = root.querySelector('[data-worship-click]');
  if (figure) mountCharacter(figure, 'tyrant', characters);
  let clicks = 0;
  if (figure) {
    let lastWorshipTrigger = 0;
    const handleWorshipClick = async (event) => {
      if (event.type === 'touchend' || event.type === 'keydown') event.preventDefault();
      const now = Date.now();
      if (now - lastWorshipTrigger < 320) return;
      lastWorshipTrigger = now;
      if (isOwner) {
        toast('你是屿主本人。', 'info');
        return;
      }
      clicks += 1;
      const counter = root.querySelector('[data-worship-count]');
      if (counter) counter.textContent = String(Math.min(clicks, 5));
      if (clicks < 5) return;
      clicks = 0;
      if (counter) counter.textContent = '0';
      if (!data.canMessage) {
        toast('今天的话已经递满了，明天再来。', 'error');
        return;
      }
      if (!data.owner || !data.owner.id) {
        toast('屿主账号不存在，暂时无法递话。', 'error');
        return;
      }
      navigate(`/messages/${encodeURIComponent(data.owner.id)}?worship=1`);
    };
    figure.addEventListener('click', handleWorshipClick);
    figure.addEventListener('touchend', handleWorshipClick, { passive: false });
    figure.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') handleWorshipClick(event);
    });
  }
}
