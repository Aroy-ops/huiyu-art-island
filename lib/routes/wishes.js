'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');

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
      requireLevel(ctx.store, viewer, 'view');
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
    requireLevel(ctx.store, ctx.user, 'full');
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
      requireLevel(ctx.store, viewer, 'view');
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
    requireLevel(ctx.store, ctx.user, 'full');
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
}

module.exports = { registerWishRoutes };
