import { api } from '../api.js';
import { state, canView, canFull } from '../store.js';
import { loadCharacterLines, mountCharacter } from '../characters.js';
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
  confirmDialog,
  lightbox,
  openModal,
  fileToDataUrl,
  onboardingLockHtml,
} from '../ui.js';

function anonymousSeal() {
  return `<span class="avatar avatar--sm wish-anon">匿</span>`;
}

function wishAuthor(wish) {
  if (wish.author) {
    return `<a class="wish-author" href="#/u/${escapeHtml(wish.author.id)}">${avatarHtml(wish.author, 'avatar--sm')}<span>${escapeHtml(wish.author.nickname)}</span></a>`;
  }
  return `<span class="wish-author">${anonymousSeal()}<span>匿名岛民</span></span>`;
}

function wishCard(wish) {
  return `
    <article class="wish-card">
      <div class="wish-card__head">
        ${wishAuthor(wish)}
        <span class="wish-time">${relativeTime(wish.createdAt)}</span>
        ${wish.mine ? '<span class="wish-mine">我的愿望</span>' : ''}
      </div>
      <p class="wish-text">${escapeHtml(wish.text)}</p>
      ${
        wish.image
          ? `<button class="wish-image" type="button" data-wish-image="${escapeHtml(wish.image)}"><img src="${escapeHtml(wish.image)}" alt="愿望图片" loading="lazy"></button>`
          : ''
      }
      <div class="wish-card__foot">
        <span>${icon('heart')} ${wish.giftCount} 份恩赐</span>
        <div>
          <button class="link-btn" type="button" data-view-gifts="${escapeHtml(wish.id)}">查看恩赐</button>
          ${canFull() ? `<button class="btn btn--cinnabar btn--small" type="button" data-give-gift="${escapeHtml(wish.id)}">送出恩赐</button>` : ''}
          ${wish.canDelete ? `<button class="link-btn link-btn--danger" type="button" data-delete-wish="${escapeHtml(wish.id)}">删除</button>` : ''}
        </div>
      </div>
    </article>`;
}

function openWishForm(onDone) {
  openModal({
    title: '写下愿望',
    subtitle: '可以附一张图片，也可以匿名。',
    body: `
      <form class="wish-form" data-wish-form>
        <div class="field">
          <label for="wish-text">你的愿望 <span class="req">*</span></label>
          <textarea class="textarea" id="wish-text" name="text" maxlength="500" placeholder="想被听见的愿望，写在这里…" required></textarea>
        </div>
        <div class="field">
          <label>附一张图片 <span class="faint">（选填）</span></label>
          <input class="input" type="file" name="file" accept="image/jpeg,image/png,image/webp">
        </div>
        <label class="wish-check"><input type="checkbox" name="anonymous"> 匿名许愿，不公开我的账号</label>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">投入愿望池</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-wish-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const text = form.text.value.trim();
        if (!text) return;
        setBusy(button, true, '投入中…');
        try {
          let image = '';
          const file = form.file.files[0];
          if (file) image = await fileToDataUrl(file);
          await api('/api/wishes', {
            method: 'POST',
            body: { text, image, anonymous: form.anonymous.checked },
          });
          close();
          toast('愿望已投入池中。', 'success');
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

function openGiftForm(wish, onDone) {
  openModal({
    title: '送出一份恩赐',
    subtitle: '可以写一句话，也可以只放一张图。',
    body: `
      <form class="wish-form" data-gift-form>
        <div class="gift-to">回应 ${wish.author ? `<b>${escapeHtml(wish.author.nickname)}</b>` : '一位匿名岛民'} 的愿望</div>
        <div class="field">
          <label for="gift-text">想说的话 <span class="faint">（选填）</span></label>
          <textarea class="textarea" id="gift-text" name="text" maxlength="500" placeholder="一句回应、一段故事，或者只是「我看见了」…"></textarea>
        </div>
        <div class="field">
          <label>附一张图片 <span class="faint">（选填）</span></label>
          <input class="input" type="file" name="file" accept="image/jpeg,image/png,image/webp">
        </div>
        <div class="field">
          <span class="field-label">展示方式</span>
          <div class="wish-choice">
            <label><input type="radio" name="visibility" value="public" checked> 公开展示</label>
            <label><input type="radio" name="visibility" value="private"> 只给许愿的人看</label>
          </div>
        </div>
        <label class="wish-check"><input type="checkbox" name="anonymous"> 匿名送出</label>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">送出恩赐</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-gift-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const text = form.text.value.trim();
        const file = form.file.files[0];
        if (!text && !file) {
          form.querySelector('.form-error').textContent = '写一句话，或者放一张图片。';
          form.querySelector('.form-error').hidden = false;
          return;
        }
        setBusy(button, true, '送出中…');
        try {
          const image = file ? await fileToDataUrl(file) : '';
          await api('/api/gifts', {
            method: 'POST',
            body: {
              wishId: wish.id,
              text,
              image,
              anonymous: form.anonymous.checked,
              visibility: form.querySelector('input[name="visibility"]:checked').value,
            },
          });
          close();
          toast('恩赐已送出。', 'success');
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

async function openGifts(wishId) {
  try {
    const data = await api(`/api/wishes/${encodeURIComponent(wishId)}/gifts`);
    const wish = data.wish;
    openModal({
      title: '来自恩赐',
      subtitle: data.canSeeAll ? '你是许愿者，可以看到所有公开与私下恩赐。' : '这里只显示公开的恩赐。',
      wide: true,
      body: `
        <div class="gift-wish-quote">「${escapeHtml(wish.text)}」</div>
        ${
          data.gifts.length
            ? `<div class="gift-list">${data.gifts
                .map(
                  (gift) => `<article class="gift-item">
                    <div class="gift-item__head">
                      ${
                        gift.author
                          ? `<a class="wish-author" href="#/u/${escapeHtml(gift.author.id)}">${avatarHtml(gift.author, 'avatar--sm')}<span>${escapeHtml(gift.author.nickname)}</span></a>`
                          : `<span class="wish-author">${anonymousSeal()}<span>匿名恩赐</span></span>`
                      }
                      <span class="gift-visibility ${gift.visibility === 'private' ? 'is-private' : ''}">${gift.visibility === 'private' ? '仅许愿者可见' : '公开'}</span>
                    </div>
                    ${gift.text ? `<p>${escapeHtml(gift.text)}</p>` : ''}
                    ${
                      gift.image
                        ? `<button class="gift-image" type="button" data-wish-image="${escapeHtml(gift.image)}"><img src="${escapeHtml(gift.image)}" alt="恩赐图片" loading="lazy"></button>`
                        : ''
                    }
                  </article>`,
                )
                .join('')}</div>`
            : '<p class="faint">还没有恩赐。愿望还在等一个回应。</p>'
        }`,
    });
  } catch (error) {
    toast(error.message, 'error');
  }
}

export async function renderWishes(root) {
  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开愿望池…')}</div>`;
  let data;
  let characters;
  try {
    [data, characters] = await Promise.all([api('/api/wishes'), loadCharacterLines()]);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('愿望池暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;

  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Wishes & gifts</span>
          <h1>许愿与恩赐</h1>
          <p>把愿望放进池子，也把回应送给另一个人。匿名不会抹掉心意。</p>
        </div>
        <div class="page-head__side">
          ${canFull() ? `<button class="btn btn--cinnabar" type="button" data-new-wish>写下愿望</button>` : `<span class="faint" style="font-size:11px">完成 10 天打卡后可以许愿</span>`}
        </div>
      </div>
      <div class="wish-board">
        <section class="wish-column">
          <div class="wish-column__head"><h2>愿望池</h2><span>${data.total} 个愿望</span></div>
          ${
            data.wishes.length
              ? `${data.wishes.map(wishCard).join('')}
                 <div class="wish-priest-dock" data-character="priest"><img src="/priest.png?v=2" alt="神父"></div>`
              : `<div class="wish-empty-panel">
                  <div class="wish-empty-copy">
                    <span class="seal">空</span>
                    <h3>愿望池还是空的</h3>
                    <p>${canFull() ? '写下第一个愿望吧。' : '完成十日淬炼后，可以在这里许愿。'}</p>
                  </div>
                  <div class="wish-empty-priest" data-character="priest"><img src="/priest.png?v=2" alt="神父"></div>
                </div>`
          }
        </section>
        <aside class="wish-aside">
          <div class="rules-mini">
            <h4>${icon('eye')}关于匿名</h4>
            <ul>
              <li>许愿时可以匿名，其他人看不到你的账号。</li>
              <li>送出恩赐时也可以匿名；匿名的恩赐连许愿者也不会看到你的账号。</li>
              <li>私下恩赐只有许愿者和屿主可见。</li>
            </ul>
          </div>
          <div class="rules-mini">
            <h4>${icon('heart')}关于恩赐</h4>
            <ul>
              <li>可以写一句话，也可以只投入一张图片。</li>
              <li>选择「公开展示」会出现在愿望下方。</li>
              <li>选择「只给许愿的人看」只有许愿者能收到。</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>`;

  const priestNode = root.querySelector('[data-character="priest"]');
  if (priestNode) mountCharacter(priestNode, 'priest', characters);

  root.querySelector('[data-new-wish]')?.addEventListener('click', () => openWishForm(() => renderWishes(root)));
  root.querySelectorAll('[data-give-gift]').forEach((button) => {
    button.addEventListener('click', () => {
      const wish = data.wishes.find((item) => item.id === button.dataset.giveGift);
      if (wish) openGiftForm(wish, () => renderWishes(root));
    });
  });
  root.querySelectorAll('[data-view-gifts]').forEach((button) => {
    button.addEventListener('click', () => openGifts(button.dataset.viewGifts));
  });
  root.querySelectorAll('[data-delete-wish]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '删除这个愿望？',
        message: '愿望和它收到的所有恩赐都会被删除。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/wishes/${encodeURIComponent(button.dataset.deleteWish)}`, { method: 'DELETE' });
        toast('愿望已删除。');
        await renderWishes(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-wish-image]').forEach((button) => {
    button.addEventListener('click', () => lightbox(button.dataset.wishImage));
  });
}
