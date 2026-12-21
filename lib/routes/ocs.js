'use strict';

const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const { requireLevel } = require('../access');
const domain = require('../domain');

function migrateLegacyOcComments(store) {
  const legacy = Array.isArray(store.db.ocComments) ? store.db.ocComments : [];
  if (!legacy.length) return;
  for (const old of legacy) {
    if (store.db.comments.some((comment) => comment.id === old.id)) continue;
    store.db.comments.push({
      id: old.id,
      postId: null,
      ocId: old.ocId,
      userId: old.userId,
      parentId: null,
      replyToId: null,
      content: old.content,
      status: 'visible',
      createdAt: old.createdAt,
      hiddenAt: null,
      hiddenBy: null,
    });
  }
  store.db.ocComments = [];
  store.save();
}

function serialize(store, viewer, oc) {
  migrateLegacyOcComments(store);
  const owner = store.userById(oc.userId);
  const likes = store.db.ocLikes.filter((item) => item.ocId === oc.id);
  const favorites = store.db.ocFavorites.filter((item) => item.ocId === oc.id);
  const comments = store.db.comments.filter((item) => item.ocId === oc.id && item.status === 'visible');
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
      requireLevel(ctx.store, viewer, 'community');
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
      requireLevel(ctx.store, viewer, 'community');
      return { ok: true, oc: serialize(ctx.store, viewer, getOc(ctx)) };
    },
    { public: true },
  );

  post(
    '/api/ocs',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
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
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  patch(
    '/api/ocs/:id',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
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
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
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
      ctx.store.db.comments = ctx.store.db.comments.filter((item) => item.ocId !== oc.id);
      ctx.store.db.likes = ctx.store.db.likes.filter((item) => {
        if (item.targetType !== 'comment') return true;
        const comment = ctx.store.db.comments.find((entry) => entry.id === item.targetId);
        return Boolean(comment);
      });
      ctx.store.save();
      return { ok: true };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/ocs/:id/like',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const oc = getOc(ctx);
      const index = ctx.store.db.ocLikes.findIndex(
        (item) => item.ocId === oc.id && item.userId === ctx.user.id,
      );
      if (index >= 0) ctx.store.db.ocLikes.splice(index, 1);
      else ctx.store.db.ocLikes.push({ id: ctx.store.nextId('ol'), ocId: oc.id, userId: ctx.user.id, createdAt: nowIso() });
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/ocs/:id/favorite',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const oc = getOc(ctx);
      const index = ctx.store.db.ocFavorites.findIndex(
        (item) => item.ocId === oc.id && item.userId === ctx.user.id,
      );
      if (index >= 0) ctx.store.db.ocFavorites.splice(index, 1);
      else ctx.store.db.ocFavorites.push({ id: ctx.store.nextId('of'), ocId: oc.id, userId: ctx.user.id, createdAt: nowIso() });
      ctx.store.save();
      return { ok: true, oc: serialize(ctx.store, ctx.user, oc) };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  get(
    '/api/ocs/:id/comments',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const oc = getOc(ctx);
      migrateLegacyOcComments(ctx.store);
      const sort = ctx.query.get('sort') === 'new' ? 'new' : 'hot';
      const all = ctx.store.db.comments
        .filter((comment) => comment.ocId === oc.id && comment.status === 'visible')
        .map((comment) => domain.serializeComment(ctx.store, comment, viewer));
      const byId = new Map(all.map((comment) => [comment.id, comment]));
      const top = [];
      const replies = new Map();
      for (const comment of all) {
        const parent = comment.parentId ? byId.get(comment.parentId) : null;
        if (parent && parent.id !== comment.id) {
          if (!replies.has(parent.id)) replies.set(parent.id, []);
          replies.get(parent.id).push(comment);
        } else {
          top.push(comment);
        }
      }
      for (const [parentId, list] of replies) {
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const parent = byId.get(parentId);
        if (parent) {
          parent.replies = list;
          parent.replyCount = list.length;
        }
      }
      top.sort((a, b) => {
        if (sort === 'new') return b.createdAt.localeCompare(a.createdAt);
        if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
        return b.createdAt.localeCompare(a.createdAt);
      });
      for (const comment of top) {
        if (!comment.replies) {
          comment.replies = [];
          comment.replyCount = 0;
        }
      }
      return { ok: true, comments: top, total: all.length, sort };
    },
    { public: true },
  );

  post(
    '/api/ocs/:id/comments',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const oc = getOc(ctx);
      const content = validate.text(ctx.body.content, { min: 1, max: 500, label: '评论', required: true });
      let parentId = null;
      let replyToId = null;
      let replyTarget = null;
      if (ctx.body.parentId) {
        const target = ctx.store.db.comments.find(
          (item) => item.id === String(ctx.body.parentId) && item.ocId === oc.id && item.status === 'visible',
        );
        if (!target) throw new ApiError(400, '要回复的评论不存在。', 'parent');
        replyTarget = target;
        replyToId = target.id;
        parentId = target.parentId || target.id;
      }
      const comment = {
        id: ctx.store.nextId('cm'),
        postId: null,
        bestowalId: null,
        ocId: oc.id,
        userId: ctx.user.id,
        parentId,
        replyToId,
        content,
        status: 'visible',
        createdAt: nowIso(),
        hiddenAt: null,
        hiddenBy: null,
      };
      ctx.store.db.comments.push(comment);
      if (oc.userId !== ctx.user.id && (!replyTarget || replyTarget.userId !== oc.userId)) {
        ctx.store.addNotification(
          oc.userId,
          'comment',
          '有新的评论',
          `${ctx.user.nickname} 评论了你的人物《${oc.name}》：${content.slice(0, 60)}`,
          `#/ocs/${oc.id}`,
        );
      }
      if (replyTarget && replyTarget.userId !== ctx.user.id) {
        ctx.store.addNotification(
          replyTarget.userId,
          'reply',
          '有人回复了你的评论',
          `${ctx.user.nickname} 回复了你：${content.slice(0, 60)}`,
          `#/ocs/${oc.id}`,
        );
      }
      ctx.store.audit(ctx.user, 'comment_create', 'comment', comment.id, `评论人物《${oc.name}》`, ctx.ip);
      ctx.store.save();
      return {
        ok: true,
        comment: domain.serializeComment(ctx.store, comment, ctx.user),
        count: domain.visibleOcCommentCount(ctx.store, oc.id),
      };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );
}

module.exports = { registerOcRoutes };
