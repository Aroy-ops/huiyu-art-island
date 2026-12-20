import { api } from '../api.js';
import { state, canWish } from '../store.js';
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
          ${canWish() ? `<button class="btn btn--cinnabar btn--small" type="button" data-give-gift="${escapeHtml(wish.id)}">送出恩赐</button>` : ''}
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
          <label class="upload-plus" title="上传图片"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label>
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
          <label class="upload-plus" title="上传图片"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label>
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

function drawingStatusLabel(status) {
  if (status === 'drawn') return '已开奖';
  if (status === 'empty') return '已结束';
  return '进行中';
}

function drawingCard(drawing) {
  const canAct = canWish();
  const isOpen = drawing.status === 'open';
  const join = drawing.joined
    ? '<span class="drawing-joined">已参与</span>'
    : drawing.mine && isOpen
      ? '<span class="drawing-owner-note">等待开奖</span>'
      : isOpen
        ? canAct
          ? `<button class="btn btn--cinnabar btn--small" type="button" data-drawing-join="${escapeHtml(drawing.id)}" ${drawing.canJoin ? '' : 'disabled'}>参与抽选</button>`
          : '<span class="faint drawing-hint">完成 7 天打卡后可参与</span>'
        : '';
  return `
    <article class="drawing-card ${drawing.youWon ? 'is-winner' : ''}" data-drawing-card="${escapeHtml(drawing.id)}">
      <div class="drawing-card__top">
        <span class="drawing-status drawing-status--${escapeHtml(drawing.status)}">${drawingStatusLabel(drawing.status)}</span>
        <span class="drawing-audience">${drawing.audience === 'followers' ? '仅粉丝可参与' : '所有人可参与'}</span>
      </div>
      <h3 class="drawing-card__title">${escapeHtml(drawing.title)}</h3>
      ${drawing.description ? `<p class="drawing-card__desc">${escapeHtml(drawing.description)}</p>` : ''}
      <div class="drawing-card__meta">
        <span>${escapeHtml(drawing.author ? drawing.author.nickname : '岛民')}</span>
        <span>·</span>
        <span>${drawing.status === 'open' ? `截止 ${formatDate(drawing.endsAt, true)}` : `开奖 ${formatDate(drawing.drawnAt || drawing.endsAt, true)}`}</span>
      </div>
      <div class="drawing-card__stats">
        <span>${icon('user')} ${drawing.participantCount} 人参与</span>
      </div>
      ${
        drawing.status === 'drawn' && drawing.winner
          ? `<div class="drawing-winner">${avatarHtml(drawing.winner, 'avatar--sm')}<span>中选者 <b>${escapeHtml(drawing.winner.nickname)}</b></span>${drawing.youWon ? '<em>你</em>' : ''}</div>`
          : drawing.status === 'empty'
            ? '<div class="drawing-winner drawing-winner--empty">到时间时没有人参与</div>'
            : ''
      }
      ${drawing.youWon ? '<p class="drawing-won-note">你被抽中了，可以给发布者留下建议或参考图。</p>' : ''}
      <div class="drawing-card__actions">
        ${join}
        ${!drawing.canJoin && drawing.joinReason && !drawing.joined && !drawing.mine && isOpen ? `<span class="drawing-join-reason">${escapeHtml(drawing.joinReason)}</span>` : ''}
        ${drawing.canViewDetail ? `<button class="link-btn" type="button" data-drawing-detail="${escapeHtml(drawing.id)}">${drawing.mine && drawing.status === 'drawn' ? '查看中选者 / 发送图像' : drawing.youWon ? '给发布者建议 / 图片' : '查看抽选'}</button>` : ''}
        ${drawing.canViewDetail && drawing.winner ? `<button class="btn btn--ghost btn--small" type="button" data-drawing-chat="${escapeHtml(drawing.id)}">私信${drawing.mine ? '中选者' : '发布者'}</button>` : ''}
        ${drawing.canDelete ? `<button class="link-btn link-btn--danger" type="button" data-delete-drawing="${escapeHtml(drawing.id)}">删除</button>` : ''}
      </div>
    </article>`;
}

function openDrawingForm(onDone) {
  openModal({
    title: '发布抽选',
    subtitle: '设置参与范围和开奖时间，到时间后系统会自动随机抽选一人。',
    wide: true,
    body: `
      <form class="wish-form" data-drawing-form>
        <div class="field"><label for="drawing-title">抽选标题 <span class="req">*</span></label><input class="input" id="drawing-title" name="title" maxlength="80" placeholder="例如：抽一个 OC 头像" required></div>
        <div class="field"><label for="drawing-description">抽选说明 <span class="faint">（选填）</span></label><textarea class="textarea" id="drawing-description" name="description" maxlength="1500" rows="5" placeholder="抽选什么、喜欢什么样的建议、想收到的参考图方向…"></textarea></div>
        <div class="field"><span class="field-label">参与范围</span><div class="wish-choice drawing-audience-choice"><label><input type="radio" name="audience" value="all" checked> 所有人</label><label><input type="radio" name="audience" value="followers"> 仅粉丝</label></div></div>
        <div class="field"><label for="drawing-duration">开奖时间</label><select class="select" id="drawing-duration" name="durationHours"><option value="1">1 小时后</option><option value="6">6 小时后</option><option value="12">12 小时后</option><option value="24" selected>1 天后</option><option value="72">3 天后</option><option value="168">7 天后</option></select></div>
        <div class="form-error" hidden></div>
        <div class="form-actions"><button class="btn btn--cinnabar" type="submit">发布抽选</button></div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('[data-drawing-form]');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '发布中…');
        try {
          await api('/api/drawings', {
            method: 'POST',
            body: {
              title: form.title.value.trim(),
              description: form.description.value.trim(),
              audience: form.querySelector('input[name="audience"]:checked').value,
              durationHours: Number(form.durationHours.value),
            },
          });
          close();
          toast('抽选已发布，到时间会自动开奖。', 'success');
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

function drawingImagesHtml(items, emptyText) {
  if (!items || !items.length) return `<p class="faint drawing-none">${emptyText}</p>`;
  return items
    .map(
      (item) => `<article class="drawing-message">
        ${item.text ? `<p>${escapeHtml(item.text)}</p>` : ''}
        ${item.image ? `<button class="drawing-message__image" type="button" data-drawing-image="${escapeHtml(item.image)}"><img src="${escapeHtml(item.image)}" alt="附图像" loading="lazy"></button>` : ''}
        <time>${relativeTime(item.createdAt)}</time>
      </article>`,
    )
    .join('');
}

function openDrawingDetail(drawing, onDone) {
  const winner = drawing.winner;
  const canFeedback = drawing.youWon;
  const canDeliver = drawing.mine && drawing.status === 'drawn' && winner;
  const participants = Array.isArray(drawing.participants) ? drawing.participants : [];
  openModal({
    title: '抽选详情',
    subtitle: drawing.title,
    wide: true,
    body: `
      <div class="drawing-detail">
        <div class="drawing-detail__status"><span class="drawing-status drawing-status--${escapeHtml(drawing.status)}">${drawingStatusLabel(drawing.status)}</span><span>${drawing.audience === 'followers' ? '仅粉丝可参与' : '所有人可参与'}</span><span>${drawing.participantCount} 人参与</span></div>
        ${drawing.description ? `<p class="drawing-detail__desc">${escapeHtml(drawing.description)}</p>` : ''}
        ${
          winner
            ? `<div class="drawing-detail__winner">${avatarHtml(winner, 'avatar--sm')}<div><span>中选者</span><strong>${escapeHtml(winner.nickname)}</strong></div>${drawing.youWon ? '<em>你</em>' : ''}</div>`
            : drawing.status === 'empty'
              ? '<p class="faint drawing-none">到时间时没有人参与，这次抽选已结束。</p>'
              : `<p class="faint drawing-none">${formatDate(drawing.endsAt, true)} 开奖</p>`
        }
        ${participants.length ? `<div class="drawing-participants"><span>参与者</span>${participants.map((user) => `<span class="drawing-participant">${avatarHtml(user, 'avatar--sm')} ${escapeHtml(user.nickname)}</span>`).join('')}</div>` : ''}
        <section class="drawing-detail__section"><h4>${drawing.youWon ? '发布者发来的图像' : '发送给中选者的图像'}</h4>${drawingImagesHtml(drawing.deliveries, drawing.youWon ? '发布者还没有发送图像。' : '还没有发送过图像。')}</section>
        <section class="drawing-detail__section"><h4>中选者的建议 / 图片</h4>${drawingImagesHtml(drawing.feedbacks, '中选者还没有留下建议。')}</section>
        ${
          canFeedback
            ? `<form class="wish-form drawing-reply-form" data-drawing-feedback-form><div class="field"><label for="drawing-feedback-text">给发布者的建议 <span class="faint">（选填）</span></label><textarea class="textarea" id="drawing-feedback-text" name="text" maxlength="1000" rows="4" placeholder="想让发布者知道什么？"></textarea></div><div class="field"><label>附一张参考图 <span class="faint">（选填）</span></label><label class="upload-plus" title="上传图片"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label></div><div class="form-error" hidden></div><div class="form-actions"><button class="btn btn--cinnabar btn--small" type="submit">发送给发布者</button></div></form>`
            : ''
        }
        ${
          canDeliver
            ? `<form class="wish-form drawing-reply-form" data-drawing-delivery-form><div class="field"><label>发送图像给中选者 <span class="req">*</span></label><label class="upload-plus" title="上传图像"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="file" accept="image/jpeg,image/png,image/webp"><span class="upload-plus__name"></span></label></div><div class="field"><label for="drawing-delivery-text">附带一句话 <span class="faint">（选填）</span></label><textarea class="textarea" id="drawing-delivery-text" name="text" maxlength="500" rows="3"></textarea></div><div class="form-error" hidden></div><div class="form-actions"><button class="btn btn--cinnabar btn--small" type="submit">发送给中选者</button></div></form>`
            : ''
        }
      </div>`,
    onMount(modal, close) {
      modal.querySelectorAll('[data-drawing-image]').forEach((button) => {
        button.addEventListener('click', () => lightbox(button.dataset.drawingImage));
      });
      const feedbackForm = modal.querySelector('[data-drawing-feedback-form]');
      feedbackForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = feedbackForm.querySelector('button[type="submit"]');
        const text = feedbackForm.text.value.trim();
        const file = feedbackForm.file.files[0];
        if (!text && !file) {
          const box = feedbackForm.querySelector('.form-error');
          box.textContent = '写一句建议或上传一张参考图。';
          box.hidden = false;
          return;
        }
        setBusy(button, true, '发送中…');
        try {
          const image = file ? await fileToDataUrl(file) : '';
          await api(`/api/drawings/${encodeURIComponent(drawing.id)}/feedback`, { method: 'POST', body: { text, image } });
          close();
          toast('建议已发送给发布者。', 'success');
          await onDone();
        } catch (error) {
          const box = feedbackForm.querySelector('.form-error');
          box.textContent = error.message;
          box.hidden = false;
          setBusy(button, false);
        }
      });
      const deliveryForm = modal.querySelector('[data-drawing-delivery-form]');
      deliveryForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = deliveryForm.querySelector('button[type="submit"]');
        const file = deliveryForm.file.files[0];
        if (!file) {
          const box = deliveryForm.querySelector('.form-error');
          box.textContent = '请选择要发送的图像。';
          box.hidden = false;
          return;
        }
        setBusy(button, true, '发送中…');
        try {
          const image = await fileToDataUrl(file);
          await api(`/api/drawings/${encodeURIComponent(drawing.id)}/delivery`, { method: 'POST', body: { text: deliveryForm.text.value.trim(), image } });
          close();
          toast('图像已发送给中选者。', 'success');
          await onDone();
        } catch (error) {
          const box = deliveryForm.querySelector('.form-error');
          box.textContent = error.message;
          box.hidden = false;
          setBusy(button, false);
        }
      });
    },
  });
}

function openDrawingChat(drawing) {
  const otherName = drawing.mine ? drawing.winner?.nickname || '中选者' : drawing.author?.nickname || '发布者';
  openModal({
    title: drawing.mine ? `与中选者 ${otherName} 私信` : `与发布者 ${otherName} 私信`,
    subtitle: '这是抽选内的私信，只有你们两个人能看到。',
    wide: true,
    body: `
      <div class="drawing-chat">
        <div class="drawing-chat__list" data-drawing-chat-list><p class="faint">正在打开私信…</p></div>
        <form class="drawing-chat__form" data-drawing-chat-form>
          <textarea class="textarea" name="content" rows="1" maxlength="1000" placeholder="写给对方…" required></textarea>
          <button class="btn btn--cinnabar btn--small" type="submit">发送</button>
          <div class="form-error" hidden></div>
        </form>
      </div>`,
    onMount(modal, close) {
      const list = modal.querySelector('[data-drawing-chat-list]');
      const form = modal.querySelector('[data-drawing-chat-form]');
      const textarea = form.querySelector('textarea');
      let messages = [];
      const grow = () => {
        textarea.style.height = 'auto';
        textarea.style.height = `${Math.max(38, textarea.scrollHeight + 2)}px`;
        textarea.style.overflowY = 'hidden';
      };
      const render = () => {
        list.innerHTML = messages.length
          ? messages
              .map((message) => `<div class="drawing-chat__message ${message.mine ? 'is-mine' : ''}"><p>${escapeHtml(message.content)}</p><time>${relativeTime(message.createdAt)}</time></div>`)
              .join('')
          : '<p class="faint drawing-none">还没有私信，打个招呼吧。</p>';
        list.scrollTop = list.scrollHeight;
      };
      api(`/api/drawings/${encodeURIComponent(drawing.id)}/messages`)
        .then((data) => {
          messages = data.messages || [];
          render();
        })
        .catch((error) => {
          list.innerHTML = `<p class="faint drawing-none">${escapeHtml(error.message)}</p>`;
        });
      textarea.addEventListener('input', grow);
      grow();
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const content = textarea.value.trim();
        if (!content) return;
        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '发送中…');
        try {
          const result = await api(`/api/drawings/${encodeURIComponent(drawing.id)}/messages`, {
            method: 'POST',
            body: { content },
          });
          messages.push(result.message);
          render();
          form.reset();
          grow();
          setBusy(button, false);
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

export async function renderWishes(root, query = new URLSearchParams()) {
  const tab = query.get('tab') === 'drawings' ? 'drawings' : 'wishes';
  if (!canWish()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开愿望池…')}</div>`;
  let data;
  let characters;
  let drawingData = { drawings: [], total: 0 };
  try {
    [data, characters, drawingData] = await Promise.all([
      api('/api/wishes'),
      loadCharacterLines(),
      api('/api/drawings').catch(() => ({ drawings: [], total: 0 })),
    ]);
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
        </div>
        <div class="page-head__side">
          ${tab === 'wishes'
            ? canWish()
              ? `<button class="btn btn--cinnabar" type="button" data-new-wish>写下愿望</button>`
              : `<span class="faint" style="font-size:11px">完成 7 天打卡后可以许愿</span>`
            : canWish()
              ? `<button class="btn btn--cinnabar" type="button" data-new-drawing>发布抽选</button>`
              : ''}
        </div>
      </div>
      <div class="wish-tabs">
        <a class="${tab === 'wishes' ? 'is-active' : ''}" href="#/wishes">愿望池 <b>${data.total || 0}</b></a>
        <a class="${tab === 'drawings' ? 'is-active' : ''}" href="#/wishes?tab=drawings">抽选 <b>${drawingData.total || 0}</b></a>
      </div>
      ${
        tab === 'wishes'
          ? `<div class="wish-board">
        <section class="wish-column">
          <div class="wish-column__head"><h2>愿望池</h2><span>${data.total} 个愿望</span></div>
          ${
            data.wishes.length
              ? data.wishes.map(wishCard).join('')
              : emptyBlock(
                  '愿望池还是空的',
                  canWish() ? '写下第一个愿望吧。' : '完成 4 天打卡后，可以在这里许愿。',
                  '',
                  'wishes',
                )
          }
        </section>
        <aside class="wish-aside">
          <figure class="wish-priest-outside" data-character="priest">
            <img src="/priest.png?v=4" alt="神父">
          </figure>
        </aside>
      </div>
      `
          : `<section class="drawing-board" id="drawings">
        <div class="drawing-board__head">
          <div><h2>抽选</h2><p>设置时间，到点随机选出一位参与者和 TA 交换建议。</p></div>
        </div>
        <div class="drawing-list">
          ${
            (drawingData.drawings || []).length
              ? drawingData.drawings.map(drawingCard).join('')
              : emptyBlock(
                  '还没有抽选',
                  canWish() ? '发布第一个抽选，邀请大家参与吧。' : '完成 4 天打卡后，可以发布或参与抽选。',
                  '',
                  'wishes',
                )
          }
        </div>
      </section>
      `
      }
    </div>`;

  const priestNode = root.querySelector('[data-character="priest"]');
  if (priestNode) mountCharacter(priestNode, 'priest', characters);

  root.querySelector('[data-new-wish]')?.addEventListener('click', () => openWishForm(() => renderWishes(root, query)));
  root.querySelectorAll('[data-new-drawing]').forEach((button) => {
    button.addEventListener('click', () => openDrawingForm(() => renderWishes(root, query)));
  });
  root.querySelectorAll('[data-drawing-join]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api(`/api/drawings/${encodeURIComponent(button.dataset.drawingJoin)}/join`, { method: 'POST' });
        toast('已参与抽选，等待开奖。', 'success');
        await renderWishes(root, query);
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  });
  root.querySelectorAll('[data-drawing-detail]').forEach((button) => {
    button.addEventListener('click', () => {
      const drawing = (drawingData.drawings || []).find((item) => item.id === button.dataset.drawingDetail);
      if (drawing) openDrawingDetail(drawing, () => renderWishes(root, query));
    });
  });
  root.querySelectorAll('[data-drawing-chat]').forEach((button) => {
    button.addEventListener('click', () => {
      const drawing = (drawingData.drawings || []).find((item) => item.id === button.dataset.drawingChat);
      if (drawing) openDrawingChat(drawing);
    });
  });
  root.querySelectorAll('[data-delete-drawing]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '删除这个抽选？',
        message: '抽选、参与记录和其中的图片都会被删除。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/drawings/${encodeURIComponent(button.dataset.deleteDrawing)}`, { method: 'DELETE' });
        toast('抽选已删除。');
        await renderWishes(root, query);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-give-gift]').forEach((button) => {
    button.addEventListener('click', () => {
      const wish = data.wishes.find((item) => item.id === button.dataset.giveGift);
      if (wish) openGiftForm(wish, () => renderWishes(root, query));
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
        await renderWishes(root, query);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  root.querySelectorAll('[data-wish-image]').forEach((button) => {
    button.addEventListener('click', () => lightbox(button.dataset.wishImage));
  });
}
