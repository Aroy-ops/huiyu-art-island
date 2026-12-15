'use strict';

const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const { requireLevel } = require('../access');

function serialize(store, viewer, oc) {
  const owner = store.userById(oc.userId);
  const likes = store.db.ocLikes.filter((item) => item.ocId === oc.id);
  const favorites = store.db.ocFavorites.filter((item) => item.ocId === oc.id);
  const comments = store.db.ocComments.filter((item) => item.ocId === oc.id);
  return {
    id: oc.id,
    name: oc.name,
    setting: oc.setting,
    image: oc.image || '',
    tags: Array.isArray(oc.tags) ? oc.tags : [],
    createdAt: oc.createdAt,
    updatedAt: oc.updatedAt || oc.createdAt,
    owner: owner ? publicUser(owner, viewer) : null,
    mine: Boolean(viewer && viewer.id === oc.userId),
    canDelete: Boolean(viewer && (viewer.id === oc.userId || ['admin', 'chancellor'].includes(viewer.role))),
    likeCount: likes.length,
    liked: Boolean(viewer && likes.some((item) => item.userId === viewer.id)),
    favoriteCount: favorites.length,
    favorited: Boolean(viewer && favorites.some((item) => item.userId === viewer.id)),
    commentCount: comments.length,
    comments: comments.slice(-40).map((comment) => {
      const author = store.userById(comment.userId);
      return {
        id: comment.id,
        content: comment.content,
        createdAt: comment.createdAt,
        author: author ? publicUser(author, viewer) : null,
      };
    }),
  };
}

function getOc(ctx) {
  const oc = ctx.store.db.ocs.find((item) => item.id === ctx.params.id);
  if (!oc) throw new ApiError(404, '这个人物不存在。', 'not_found');
  return oc;
}

function registerOcRoutes() {
  get(
    '/api/ocs',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      const list = ctx.store.db.ocs
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((oc) => serialize(ctx.store, viewer, oc));
      return { ok: true, ocs: list };
    },
    { public: true },
  );

  get(
    '/api/ocs/:id',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      return { ok: true, oc: serialize(ctx.store, viewer, getOc(ctx)) };
    },
    { public: true },
  );

  post(
    '/api/ocs',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const name = validate.text(ctx.body.name, { min: 1, max: 40, label: '人物名', required: true });
      const setting = validate.text(ctx.body.setting, { min: 1, max: 5000, label: '人物设定', required: true });
      const tags = Array.isArray(ctx.body.tags)
        ? ctx.body.tags.map((tag) => String(tag).trim().slice(0, 20)).filter(Boolean).slice(0, 8)
        : [];
      const image = ctx.body.image ? saveImage(ctx.body.image, 'oc') : '';
      const oc = {
        id: ctx.store.nextId('oc'),
        userId: ctx.user.id,
        name,
        setting,
        tags,
        image,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      ctx.store.db.ocs.push(oc);
      ctx.store.audit(ctx.user, 'oc_create', 'oc', oc.id, `创建人物「${name}」`, ctx.ip);
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  patch(
    '/api/ocs/:id',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const oc = getOc(ctx);
      if (oc.userId !== ctx.user.id && ctx.user.role !== 'admin') {
        throw new ApiError(403, '只能修改自己的人物。', 'forbidden');
      }
      if (ctx.body.name !== undefined) {
        oc.name = validate.text(ctx.body.name, { min: 1, max: 40, label: '人物名', required: true });
      }
      if (ctx.body.setting !== undefined) {
        oc.setting = validate.text(ctx.body.setting, { min: 1, max: 5000, label: '人物设定', required: true });
      }
      if (Array.isArray(ctx.body.tags)) {
        oc.tags = ctx.body.tags.map((tag) => String(tag).trim().slice(0, 20)).filter(Boolean).slice(0, 8);
      }
      if (ctx.body.image) {
        if (oc.image) deleteImage(oc.image);
        oc.image = saveImage(ctx.body.image, 'oc');
      }
      oc.updatedAt = nowIso();
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  del(
    '/api/ocs/:id',
    async (ctx) => {
      const oc = getOc(ctx);
      if (oc.userId !== ctx.user.id && !['admin', 'chancellor'].includes(ctx.user.role)) {
        throw new ApiError(403, '只能删除自己的人物。', 'forbidden');
      }
      if (oc.image) deleteImage(oc.image);
      ctx.store.db.ocs = ctx.store.db.ocs.filter((item) => item.id !== oc.id);
      ctx.store.db.ocLikes = ctx.store.db.ocLikes.filter((item) => item.ocId !== oc.id);
      ctx.store.db.ocFavorites = ctx.store.db.ocFavorites.filter((item) => item.ocId !== oc.id);
      ctx.store.db.ocComments = ctx.store.db.ocComments.filter((item) => item.ocId !== oc.id);
      ctx.store.save();
      return { ok: true };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/ocs/:id/like',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const oc = getOc(ctx);
      const index = ctx.store.db.ocLikes.findIndex(
        (item) => item.ocId === oc.id && item.userId === ctx.user.id,
      );
      if (index >= 0) ctx.store.db.ocLikes.splice(index, 1);
      else ctx.store.db.ocLikes.push({ id: ctx.store.nextId('ol'), ocId: oc.id, userId: ctx.user.id, createdAt: nowIso() });
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/ocs/:id/favorite',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const oc = getOc(ctx);
      const index = ctx.store.db.ocFavorites.findIndex(
        (item) => item.ocId === oc.id && item.userId === ctx.user.id,
      );
      if (index >= 0) ctx.store.db.ocFavorites.splice(index, 1);
      else ctx.store.db.ocFavorites.push({ id: ctx.store.nextId('of'), ocId: oc.id, userId: ctx.user.id, createdAt: nowIso() });
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/ocs/:id/comments',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const oc = getOc(ctx);
      const content = validate.text(ctx.body.content, { min: 1, max: 1000, label: '评论', required: true });
      ctx.store.db.ocComments.push({
        id: ctx.store.nextId('om'),
        ocId: oc.id,
        userId: ctx.user.id,
        content,
        createdAt: nowIso(),
      });
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );
}

module.exports = { registerOcRoutes };
