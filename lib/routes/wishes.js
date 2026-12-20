'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');
const { settleDrawings } = require('../drawings');

function serializeDrawing(store, viewer, drawing) {
  const creator = store.userById(drawing.userId);
  const winner = drawing.winnerId ? store.userById(drawing.winnerId) : null;
  const isCreator = Boolean(viewer && viewer.id === drawing.userId);
  const isWinner = Boolean(viewer && viewer.id === drawing.winnerId);
  const isAdmin = Boolean(viewer && viewer.role === 'admin');
  // 抽选后的建议、参考图和发送图像只属于发布者与中选者。
  const canSeeDetail = isCreator || isWinner;
  const participants = [...new Set(Array.isArray(drawing.participantIds) ? drawing.participantIds : [])]
    .filter((id) => store.userById(id));
  let canJoin = false;
  let joinReason = '';
  if (!viewer) joinReason = '登录后可以参与';
  else if (isCreator) joinReason = '不能参加自己发布的抽选';
  else if (drawing.status !== 'open') joinReason = drawing.status === 'empty' ? '抽选已结束' : '已开奖';
  else if (participants.includes(viewer.id)) joinReason = '已参与';
  else if (
    drawing.audience === 'followers' &&
    !isAdmin &&
    !store.db.follows.some((follow) => follow.followerId === viewer.id && follow.followingId === drawing.userId)
  ) {
    joinReason = '仅关注发布者的人可以参与';
  } else {
    canJoin = true;
  }
  return {
    id: drawing.id,
    title: drawing.title,
    description: drawing.description || '',
    audience: drawing.audience === 'followers' ? 'followers' : 'all',
    createdAt: drawing.createdAt,
    endsAt: drawing.endsAt,
    drawnAt: drawing.drawnAt || null,
    status: drawing.status,
    participantCount: participants.length,
    joined: Boolean(viewer && participants.includes(viewer.id)),
    canJoin,
    joinReason,
    mine: isCreator,
    canDelete: Boolean(isCreator || isAdmin),
    canViewDetail: canSeeDetail,
    youWon: isWinner,
    author: creator ? publicUser(creator, viewer) : null,
    winner: canSeeDetail && winner ? publicUser(winner, viewer) : null,
    feedbacks: canSeeDetail
      ? (drawing.feedbacks || []).map((item) => ({
          id: item.id,
          text: item.text || '',
          image: item.image || '',
          createdAt: item.createdAt,
        }))
      : [],
    deliveries: canSeeDetail
      ? (drawing.deliveries || []).map((item) => ({
          id: item.id,
          text: item.text || '',
          image: item.image || '',
          createdAt: item.createdAt,
        }))
      : [],
    participants: isCreator
      ? participants.map((id) => publicUser(store.userById(id), viewer)).filter(Boolean)
      : undefined,
  };
}

function canSeeGift(viewer, wish, gift) {
  if (gift.visibility === 'public') return true;
  if (!viewer) return false;
  return viewer.id === wish.userId || viewer.id === gift.userId || viewer.role === 'admin';
}

function serializeGift(store, viewer, wish, gift) {
  const author = store.userById(gift.userId);
  const showAuthor = author && (!gift.anonymous || (viewer && viewer.role === 'admin'));
  return {
    id: gift.id,
    wishId: gift.wishId,
    text: gift.text || '',
    image: gift.image || '',
    anonymous: Boolean(gift.anonymous),
    visibility: gift.visibility,
    createdAt: gift.createdAt,
    author: showAuthor ? publicUser(author, viewer) : null,
    canDelete: Boolean(viewer && (viewer.id === gift.userId || viewer.role === 'admin')),
  };
}

function serializeWish(store, viewer, wish, { withGifts = false } = {}) {
  const owner = store.userById(wish.userId);
  const mine = Boolean(viewer && viewer.id === wish.userId);
  const gifts = store.db.gifts
    .filter((gift) => gift.wishId === wish.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const visibleGifts = gifts.filter((gift) => canSeeGift(viewer, wish, gift));
  const publicCount = gifts.filter((gift) => gift.visibility === 'public').length;
  const data = {
    id: wish.id,
    text: wish.text || '',
    image: wish.image || '',
    anonymous: Boolean(wish.anonymous),
    createdAt: wish.createdAt,
    mine,
    giftCount: mine || (viewer && viewer.role === 'admin') ? gifts.length : publicCount,
    publicGiftCount: publicCount,
    author: owner && (!wish.anonymous || mine || (viewer && viewer.role === 'admin'))
      ? publicUser(owner, viewer)
      : null,
    canDelete: Boolean(viewer && (viewer.id === wish.userId || viewer.role === 'admin')),
  };
  if (withGifts) {
    data.gifts = visibleGifts.map((gift) => serializeGift(store, viewer, wish, gift));
  }
  return data;
}

function registerWishRoutes() {
  get(
    '/api/wishes',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'wish');
      const page = validate.integer(ctx.query.get('page'), { min: 1, max: 200, fallback: 1 });
      const pageSize = validate.integer(ctx.query.get('pageSize'), { min: 1, max: 30, fallback: 20 });
      const all = ctx.store.db.wishes
        .filter((wish) => wish.status !== 'hidden')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const start = (page - 1) * pageSize;
      return {
        ok: true,
        wishes: all.slice(start, start + pageSize).map((wish) => serializeWish(ctx.store, viewer, wish)),
        total: all.length,
        page,
        pages: Math.max(1, Math.ceil(all.length / pageSize)),
      };
    },
    { public: true },
  );

  post('/api/wishes', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    const bucket = rateLimit.check(`wish:${ctx.user.id}`, 5, 24 * 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '今天许愿的次数太多了，明天再来。', 'rate_limit');
    const text = validate.text(ctx.body.text, { min: 1, max: 500, label: '愿望', required: true });
    const image = ctx.body.image ? saveImage(ctx.body.image, 'wish') : '';
    const wish = {
      id: ctx.store.nextId('w'),
      userId: ctx.user.id,
      text,
      image,
      anonymous: Boolean(ctx.body.anonymous),
      status: 'visible',
      createdAt: nowIso(),
    };
    ctx.store.db.wishes.push(wish);
    ctx.store.audit(ctx.user, 'wish_create', 'wish', wish.id, '许下一个愿望', ctx.ip);
    ctx.store.save();
    return { ok: true, wish: serializeWish(ctx.store, ctx.user, wish) };
  });

  get(
    '/api/wishes/:id/gifts',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'wish');
      const wish = ctx.store.db.wishes.find((item) => item.id === ctx.params.id);
      if (!wish || wish.status === 'hidden') throw new ApiError(404, '这个愿望不存在。', 'not_found');
      const isOwner = viewer && viewer.id === wish.userId;
      const isAdmin = viewer && viewer.role === 'admin';
      const gifts = ctx.store.db.gifts
        .filter((gift) => gift.wishId === wish.id)
        .filter((gift) => canSeeGift(viewer, wish, gift))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((gift) => serializeGift(ctx.store, viewer, wish, gift));
      return {
        ok: true,
        wish: serializeWish(ctx.store, viewer, wish),
        gifts,
        canSeeAll: Boolean(isOwner || isAdmin),
      };
    },
    { public: true },
  );

  post('/api/gifts', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    const bucket = rateLimit.check(`gift:${ctx.user.id}`, 20, 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '恩赐太频繁了，休息一下。', 'rate_limit');
    const wish = ctx.store.db.wishes.find((item) => item.id === String(ctx.body.wishId || '') && item.status !== 'hidden');
    if (!wish) throw new ApiError(404, '这个愿望不存在。', 'not_found');
    const text = validate.text(ctx.body.text, { max: 500, label: '恩赐' });
    if (!text && !ctx.body.image) throw new ApiError(400, '写一句话或投入一张图片。', 'empty');
    const visibility = validate.oneOf(ctx.body.visibility || 'public', ['public', 'private'], '展示方式');
    const gift = {
      id: ctx.store.nextId('gf'),
      wishId: wish.id,
      userId: ctx.user.id,
      text,
      image: ctx.body.image ? saveImage(ctx.body.image, 'gift') : '',
      anonymous: Boolean(ctx.body.anonymous),
      visibility,
      createdAt: nowIso(),
    };
    ctx.store.db.gifts.push(gift);
    if (wish.userId !== ctx.user.id) {
      ctx.store.addNotification(
        wish.userId,
        'gift',
        '收到一份恩赐',
        `${gift.anonymous ? '一位匿名岛民' : ctx.user.nickname} 回应了你的愿望。`,
        '#/wishes',
      );
    }
    ctx.store.audit(ctx.user, 'gift_create', 'wish', wish.id, `给愿望送出恩赐（${visibility}）`, ctx.ip);
    ctx.store.save();
    return { ok: true, gift: serializeGift(ctx.store, ctx.user, wish, gift) };
  });

  del('/api/wishes/:id', async (ctx) => {
    const wish = ctx.store.db.wishes.find((item) => item.id === ctx.params.id);
    if (!wish) throw new ApiError(404, '这个愿望不存在。', 'not_found');
    if (wish.userId !== ctx.user.id && ctx.user.role !== 'admin') {
      throw new ApiError(403, '只能删除自己的愿望。', 'forbidden');
    }
    wish.status = 'hidden';
    const gifts = ctx.store.db.gifts.filter((gift) => gift.wishId === wish.id);
    for (const gift of gifts) if (gift.image) deleteImage(gift.image);
    ctx.store.db.gifts = ctx.store.db.gifts.filter((gift) => gift.wishId !== wish.id);
    if (wish.image) deleteImage(wish.image);
    ctx.store.audit(ctx.user, 'wish_delete', 'wish', wish.id, '删除愿望', ctx.ip);
    ctx.store.save();
    return { ok: true };
  });

  /* ---------------- 抽选 ---------------- */
  get(
    '/api/drawings',
    async (ctx) => {
      settleDrawings(ctx.store);
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'wish');
      const drawings = ctx.store.db.drawings
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 80)
        .map((drawing) => serializeDrawing(ctx.store, viewer, drawing));
      return { ok: true, drawings, total: drawings.length };
    },
    { public: true },
  );

  post('/api/drawings', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    const bucket = rateLimit.check(`drawing:${ctx.user.id}`, 5, 24 * 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '今天发布的抽选太多了，明天再来。', 'rate_limit');
    const title = validate.text(ctx.body.title, { min: 2, max: 80, label: '抽选标题', required: true });
    const description = validate.text(ctx.body.description, { max: 1500, label: '抽选说明' });
    const audience = validate.oneOf(ctx.body.audience || 'all', ['all', 'followers'], '参与范围');
    const durationHours = validate.integer(ctx.body.durationHours, {
      min: 1,
      max: 168,
      fallback: 24,
      label: '抽选时长',
    });
    const drawing = {
      id: ctx.store.nextId('dr'),
      userId: ctx.user.id,
      title,
      description,
      audience,
      endsAt: new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString(),
      createdAt: nowIso(),
      status: 'open',
      participantIds: [],
      winnerId: null,
      drawnAt: null,
      feedbacks: [],
      deliveries: [],
      messages: [],
    };
    ctx.store.db.drawings.push(drawing);
    ctx.store.audit(ctx.user, 'drawing_create', 'drawing', drawing.id, `发布抽选《${title}》`, ctx.ip);
    ctx.store.save();
    return { ok: true, drawing: serializeDrawing(ctx.store, ctx.user, drawing) };
  });

  post('/api/drawings/:id/join', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    settleDrawings(ctx.store);
    const drawing = ctx.store.db.drawings.find((item) => item.id === ctx.params.id);
    if (!drawing) throw new ApiError(404, '这个抽选不存在。', 'not_found');
    if (drawing.userId === ctx.user.id) throw new ApiError(400, '不能参加自己发布的抽选。', 'self');
    if (drawing.status !== 'open') throw new ApiError(409, '这个抽选已经结束了。', 'ended');
    if ((drawing.participantIds || []).includes(ctx.user.id)) {
      throw new ApiError(409, '你已经参加过这个抽选了。', 'joined');
    }
    if (
      drawing.audience === 'followers' &&
      ctx.user.role !== 'admin' &&
      !ctx.store.db.follows.some(
        (follow) => follow.followerId === ctx.user.id && follow.followingId === drawing.userId,
      )
    ) {
      throw new ApiError(403, '这个抽选仅限发布者的粉丝参与。', 'followers_only');
    }
    drawing.participantIds = Array.isArray(drawing.participantIds) ? drawing.participantIds : [];
    drawing.participantIds.push(ctx.user.id);
    if (drawing.userId !== ctx.user.id) {
      ctx.store.addNotification(
        drawing.userId,
        'drawing_join',
        '有人参与了你的抽选',
        `${ctx.user.nickname} 参与了《${drawing.title}》。`,
        '#/wishes',
      );
    }
    ctx.store.audit(ctx.user, 'drawing_join', 'drawing', drawing.id, `参与抽选《${drawing.title}》`, ctx.ip);
    ctx.store.save();
    return { ok: true, drawing: serializeDrawing(ctx.store, ctx.user, drawing) };
  });

  post('/api/drawings/:id/feedback', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    settleDrawings(ctx.store);
    const drawing = ctx.store.db.drawings.find((item) => item.id === ctx.params.id);
    if (!drawing) throw new ApiError(404, '这个抽选不存在。', 'not_found');
    if (drawing.winnerId !== ctx.user.id) throw new ApiError(403, '只有中选者可以给发布者写建议。', 'forbidden');
    const text = validate.text(ctx.body.text, { max: 1000, label: '建议' });
    if (!text && !ctx.body.image) throw new ApiError(400, '写一句建议或上传一张参考图。', 'empty');
    const feedback = {
      id: ctx.store.nextId('df'),
      userId: ctx.user.id,
      text,
      image: ctx.body.image ? saveImage(ctx.body.image, 'drawing-feedback') : '',
      createdAt: nowIso(),
    };
    drawing.feedbacks = Array.isArray(drawing.feedbacks) ? drawing.feedbacks : [];
    drawing.feedbacks.push(feedback);
    ctx.store.addNotification(
      drawing.userId,
      'drawing_feedback',
      '中选者发来了建议',
      `${ctx.user.nickname} 在《${drawing.title}》中留下了建议或参考图。`,
      '#/wishes',
    );
    ctx.store.audit(ctx.user, 'drawing_feedback', 'drawing', drawing.id, `给抽选《${drawing.title}》留言`, ctx.ip);
    ctx.store.save();
    return { ok: true, drawing: serializeDrawing(ctx.store, ctx.user, drawing) };
  });

  post('/api/drawings/:id/delivery', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    settleDrawings(ctx.store);
    const drawing = ctx.store.db.drawings.find((item) => item.id === ctx.params.id);
    if (!drawing) throw new ApiError(404, '这个抽选不存在。', 'not_found');
    if (drawing.userId !== ctx.user.id) throw new ApiError(403, '只有发布者可以给中选者发送图像。', 'forbidden');
    if (!drawing.winnerId) throw new ApiError(400, '这个抽选还没有中选者。', 'no_winner');
    if (!ctx.body.image) throw new ApiError(400, '请选择要发送的图像。', 'image_required');
    const text = validate.text(ctx.body.text, { max: 500, label: '附图说明' });
    const delivery = {
      id: ctx.store.nextId('dv'),
      userId: ctx.user.id,
      text,
      image: saveImage(ctx.body.image, 'drawing-delivery'),
      createdAt: nowIso(),
    };
    drawing.deliveries = Array.isArray(drawing.deliveries) ? drawing.deliveries : [];
    drawing.deliveries.push(delivery);
    ctx.store.addNotification(
      drawing.winnerId,
      'drawing_delivery',
      '发布者给你发来了图像',
      `《${drawing.title}》的发布者给你发送了一张图像。`,
      '#/wishes',
    );
    ctx.store.audit(ctx.user, 'drawing_delivery', 'drawing', drawing.id, `给抽选中选者发送图像`, ctx.ip);
    ctx.store.save();
    return { ok: true, drawing: serializeDrawing(ctx.store, ctx.user, drawing) };
  });

  get('/api/drawings/:id/messages', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    const drawing = ctx.store.db.drawings.find((item) => item.id === ctx.params.id);
    if (!drawing) throw new ApiError(404, '这个抽选不存在。', 'not_found');
    if (!drawing.winnerId) throw new ApiError(400, '开奖后才能私信。', 'not_drawn');
    if (ctx.user.id !== drawing.userId && ctx.user.id !== drawing.winnerId) {
      throw new ApiError(403, '只有发布者和中选者可以私信。', 'forbidden');
    }
    const otherId = ctx.user.id === drawing.userId ? drawing.winnerId : drawing.userId;
    const other = ctx.store.userById(otherId);
    const messages = (drawing.messages || []).map((message) => ({
      id: message.id,
      content: message.content,
      createdAt: message.createdAt,
      mine: message.userId === ctx.user.id,
    }));
    return { ok: true, messages, other: other ? publicUser(other, ctx.user) : null };
  });

  post('/api/drawings/:id/messages', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'wish');
    const drawing = ctx.store.db.drawings.find((item) => item.id === ctx.params.id);
    if (!drawing) throw new ApiError(404, '这个抽选不存在。', 'not_found');
    if (!drawing.winnerId) throw new ApiError(400, '开奖后才能私信。', 'not_drawn');
    if (ctx.user.id !== drawing.userId && ctx.user.id !== drawing.winnerId) {
      throw new ApiError(403, '只有发布者和中选者可以私信。', 'forbidden');
    }
    const content = validate.text(ctx.body.content, { min: 1, max: 1000, label: '私信', required: true });
    const otherId = ctx.user.id === drawing.userId ? drawing.winnerId : drawing.userId;
    const message = {
      id: ctx.store.nextId('msg'),
      userId: ctx.user.id,
      content,
      createdAt: nowIso(),
    };
    drawing.messages = Array.isArray(drawing.messages) ? drawing.messages : [];
    drawing.messages.push(message);
    if (drawing.messages.length > 300) drawing.messages.splice(0, drawing.messages.length - 300);
    ctx.store.addNotification(
      otherId,
      'drawing_message',
      '抽选私信',
      `${ctx.user.nickname}：${content.slice(0, 80)}`,
      '#/wishes?tab=drawings',
    );
    ctx.store.save();
    return {
      ok: true,
      message: { id: message.id, content: message.content, createdAt: message.createdAt, mine: true },
    };
  });

  del('/api/drawings/:id', async (ctx) => {
    const drawing = ctx.store.db.drawings.find((item) => item.id === ctx.params.id);
    if (!drawing) throw new ApiError(404, '这个抽选不存在。', 'not_found');
    if (drawing.userId !== ctx.user.id && ctx.user.role !== 'admin') {
      throw new ApiError(403, '只能删除自己的抽选。', 'forbidden');
    }
    for (const item of [...(drawing.feedbacks || []), ...(drawing.deliveries || [])]) {
      if (item.image) deleteImage(item.image);
    }
    ctx.store.db.drawings = ctx.store.db.drawings.filter((item) => item.id !== drawing.id);
    ctx.store.audit(ctx.user, 'drawing_delete', 'drawing', drawing.id, `删除抽选《${drawing.title}》`, ctx.ip);
    ctx.store.save();
    return { ok: true };
  });
}

module.exports = { registerWishRoutes };
