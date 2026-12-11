import { api } from '../api.js';
import { state, canFull } from '../store.js';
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

function openWorshipMessage(onDone) {
  openModal({
    title: '向屿主递话',
    subtitle: '每天只有一次机会。这句话会作为私信送到屿主那里。',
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
          <p>点击屿主五次，才能递上一句话。每天只有一次机会。</p>
        </div>
        <div class="page-head__side">${data.usedToday ? '<span class="role-badge">今日已递话</span>' : ''}</div>
      </div>
      <section class="worship-stage">
        <div class="worship-figure" data-character="tyrant" data-worship-click>
          <img src="/tyrant.png" alt="屿主">
        </div>
        <div class="worship-copy">
          <span class="eyebrow">The tyrant</span>
          <h2>屿主 · 暴君</h2>
          <p>她不会轻易听人说话。点她五次，才轮到你开口。</p>
          <div class="worship-counter"><b data-worship-count>0</b> / 5</div>
          <p class="worship-hint">${isOwner ? '你是屿主本人。' : data.usedToday ? '今天的话已经递过了，明天再来。' : '还差五次触碰。'}</p>
        </div>
      </section>
    </div>`;
  const figure = root.querySelector('[data-worship-click]');
  if (figure) mountCharacter(figure, 'tyrant', characters);
  let clicks = 0;
  if (figure) {
    figure.addEventListener('click', async () => {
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
      if (data.usedToday) {
        toast('今天的话已经递过了，明天再来。', 'error');
        return;
      }
      openWorshipMessage(() => renderWorship(root));
    });
  }
}
