'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');

function follows(store, followerId, followingId) {
  return store.db.follows.some(
    (follow) => follow.followerId === followerId && follow.followingId === followingId,
  );
}

function canSee(store, viewer, moment) {
  if (!viewer) return false;
  if (viewer.id === moment.userId || viewer.role === 'admin') return true;
  if (moment.visibility === 'public') return true;
  return follows(store, viewer.id, moment.userId);
}

function serialize(store, viewer, moment) {
  const author = store.userById(moment.userId);
  const likes = store.db.momentLikes.filter((like) => like.momentId === moment.id);
  const comments = store.db.momentComments.filter((comment) => comment.momentId === moment.id);
  return {
    id: moment.id,
    content: moment.content,
    image: moment.image || '',
    visibility: moment.visibility || 'public',
    createdAt: moment.createdAt,
    author: author ? publicUser(author, viewer) : null,
    likeCount: likes.length,
    liked: Boolean(viewer && likes.some((like) => like.userId === viewer.id)),
    commentCount: comments.length,
    comments: comments.slice(-30).map((comment) => {
      const commenter = store.userById(comment.userId);
      return {
        id: comment.id,
        content: comment.content,
        createdAt: comment.createdAt,
        author: commenter ? publicUser(commenter, viewer) : null,
      };
    }),
    mine: Boolean(viewer && viewer.id === moment.userId),
    canDelete: Boolean(
      viewer && (viewer.id === moment.userId || ['admin', 'chancellor'].includes(viewer.role)),
    ),
  };
}

function registerMomentRoutes() {
  get(
    '/api/moments',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const items = ctx.store.db.moments
        .filter((moment) => canSee(ctx.store, viewer, moment))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((moment) => serialize(ctx.store, viewer, moment));
      return { ok: true, moments: items };
    },
    { public: true },
  );

  post(
    '/api/moments',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const content = validate.text(ctx.body.content, { max: 2000, label: '动态正文' });
      const image = ctx.body.image ? saveImage(ctx.body.image, 'moment') : '';
      if (!content && !image) throw new ApiError(400, '写一句话或放一张图。', 'empty');
      const visibility = validate.oneOf(ctx.body.visibility, ['public', 'followers'], '可见范围');
      const moment = {
        id: ctx.store.nextId('mo'),
        userId: ctx.user.id,
        content,
        image,
        visibility,
        createdAt: nowIso(),
      };
      ctx.store.db.moments.push(moment);
      ctx.store.audit(ctx.user, 'moment_create', 'moment', moment.id, '发布动态', ctx.ip);
      ctx.store.save();
      return { ok: true, moment: serialize(ctx.store, ctx.user, moment) };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post('/api/moments/:id/like', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'community');
    const moment = ctx.store.db.moments.find((item) => item.id === ctx.params.id);
    if (!moment || !canSee(ctx.store, ctx.user, moment)) throw new ApiError(404, '这条动态不存在。', 'not_found');
    const index = ctx.store.db.momentLikes.findIndex(
      (like) => like.momentId === moment.id && like.userId === ctx.user.id,
    );
    if (index >= 0) {
      ctx.store.db.momentLikes.splice(index, 1);
    } else {
      ctx.store.db.momentLikes.push({
        id: ctx.store.nextId('ml'),
        momentId: moment.id,
        userId: ctx.user.id,
        createdAt: nowIso(),
      });
    }
    ctx.store.save();
    return { ok: true, moment: serialize(ctx.store, ctx.user, moment) };
  });

  del(
    '/api/moments/:id',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const moment = ctx.store.db.moments.find((item) => item.id === ctx.params.id);
      if (!moment) throw new ApiError(404, '这条动态不存在。', 'not_found');
      if (moment.userId !== ctx.user.id && !['admin', 'chancellor'].includes(ctx.user.role)) {
        throw new ApiError(403, '只能撤回自己的动态。', 'forbidden');
      }
      if (moment.image) deleteImage(moment.image);
      ctx.store.db.moments = ctx.store.db.moments.filter((item) => item.id !== moment.id);
      ctx.store.db.momentLikes = ctx.store.db.momentLikes.filter((item) => item.momentId !== moment.id);
      ctx.store.db.momentComments = ctx.store.db.momentComments.filter((item) => item.momentId !== moment.id);
      ctx.store.save();
      return { ok: true };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post('/api/moments/:id/comments', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'community');
    const moment = ctx.store.db.moments.find((item) => item.id === ctx.params.id);
    if (!moment || !canSee(ctx.store, ctx.user, moment)) throw new ApiError(404, '这条动态不存在。', 'not_found');
    const bucket = rateLimit.check(`moment-comment:${ctx.user.id}`, 40, 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '评论太频繁了。', 'rate_limit');
    const content = validate.text(ctx.body.content, { min: 1, max: 500, label: '评论', required: true });
    const comment = {
      id: ctx.store.nextId('mc'),
      momentId: moment.id,
      userId: ctx.user.id,
      content,
      createdAt: nowIso(),
    };
    ctx.store.db.momentComments.push(comment);
    ctx.store.save();
    return { ok: true, moment: serialize(ctx.store, ctx.user, moment) };
  });
}

module.exports = { registerMomentRoutes };
