'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');
const { hasRole, hasAnyRole } = require('../roles');
const domain = require('../domain');

function serializeTeaching(store, viewer, teaching, { withComments = false } = {}) {
  const author = store.userById(teaching.userId);
  const comments = store.db.teachingComments
    .filter((comment) => comment.teachingId === teaching.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const data = {
    id: teaching.id,
    title: teaching.title,
    description: teaching.description || '',
    image: teaching.image,
    createdAt: teaching.createdAt,
    author: publicUser(author, viewer),
    mine: Boolean(viewer && viewer.id === teaching.userId),
    commentCount: comments.length,
    canDelete: Boolean(viewer && (viewer.id === teaching.userId || viewer.role === 'admin')),
  };
  if (withComments) {
    data.comments = comments.map((comment) => ({
      id: comment.id,
      text: comment.text,
      createdAt: comment.createdAt,
      author: publicUser(store.userById(comment.userId), viewer),
    }));
  }
  return data;
}

function registerTeachingRoutes() {
  get(
    '/api/teachings',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const list = ctx.store.db.teachings
        .filter((teaching) => teaching.status !== 'hidden')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const canTeach = Boolean(
        viewer &&
        (viewer.role === 'admin' ||
          (hasRole(viewer, 'teacher') && domain.onboarding(ctx.store, viewer).canCommunity)),
      );
      return {
        ok: true,
        teachings: list.map((teaching) => serializeTeaching(ctx.store, viewer, teaching)),
        canTeach,
      };
    },
    { public: true },
  );

  post('/api/teachings', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'community');
    const bucket = rateLimit.check(`teaching:${ctx.user.id}`, 5, 24 * 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '今天提交的习作太多了。', 'rate_limit');
    if (!ctx.body.image) throw new ApiError(400, '请上传习作图片。', 'image_required');
    const title = validate.text(ctx.body.title, { min: 2, max: 80, label: '习作名', required: true });
    const description = validate.text(ctx.body.description, { max: 1000, label: '想请教的问题' });
    const teaching = {
      id: ctx.store.nextId('tg'),
      userId: ctx.user.id,
      title,
      description,
      image: saveImage(ctx.body.image, 'teaching'),
      status: 'visible',
      createdAt: nowIso(),
    };
    ctx.store.db.teachings.push(teaching);
      for (const teacher of ctx.store.db.users.filter((user) => hasAnyRole(user, ['teacher', 'admin']))) {
      ctx.store.addNotification(
        teacher.id,
        'teaching_new',
        '有新的习作请教',
        `${ctx.user.nickname} 上传了《${title}》。`,
        '#/teaching',
      );
    }
    ctx.store.audit(ctx.user, 'teaching_create', 'teaching', teaching.id, `上传习作《${title}》`, ctx.ip);
    ctx.store.save();
    return { ok: true, teaching: serializeTeaching(ctx.store, ctx.user, teaching) };
  });

  get(
    '/api/teachings/:id',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const teaching = ctx.store.db.teachings.find((item) => item.id === ctx.params.id && item.status !== 'hidden');
      if (!teaching) throw new ApiError(404, '这个习作不存在。', 'not_found');
      const canTeach = Boolean(
        viewer &&
        (viewer.role === 'admin' ||
          (hasRole(viewer, 'teacher') && domain.onboarding(ctx.store, viewer).canCommunity)),
      );
      return {
        ok: true,
        teaching: serializeTeaching(ctx.store, viewer, teaching, { withComments: true }),
        canTeach,
      };
    },
    { public: true },
  );

  post('/api/teachings/:id/comments', async (ctx) => {
      if (!hasAnyRole(ctx.user, ['teacher', 'admin'])) {
      throw new ApiError(403, '只有教师和屿主可以回复教学区。', 'forbidden');
    }
    requireLevel(ctx.store, ctx.user, 'community');
    const teaching = ctx.store.db.teachings.find((item) => item.id === ctx.params.id && item.status !== 'hidden');
    if (!teaching) throw new ApiError(404, '这个习作不存在。', 'not_found');
    const text = validate.text(ctx.body.text, { min: 1, max: 1000, label: '评语', required: true });
    const comment = {
      id: ctx.store.nextId('tgc'),
      teachingId: teaching.id,
      userId: ctx.user.id,
      text,
      createdAt: nowIso(),
    };
    ctx.store.db.teachingComments.push(comment);
    if (teaching.userId !== ctx.user.id) {
      ctx.store.addNotification(
        teaching.userId,
        'teaching_comment',
        '老师回复了你的习作',
        `${ctx.user.nickname} 在《${teaching.title}》下留了建议。`,
        '#/teaching',
      );
    }
    ctx.store.audit(ctx.user, 'teaching_comment', 'teaching', teaching.id, '教学区评语', ctx.ip);
    ctx.store.save();
    return { ok: true, comment: serializeTeaching(ctx.store, ctx.user, teaching, { withComments: true }).comments.slice(-1)[0] };
  });

  del('/api/teachings/:id', async (ctx) => {
    const teaching = ctx.store.db.teachings.find((item) => item.id === ctx.params.id);
    if (!teaching) throw new ApiError(404, '这个习作不存在。', 'not_found');
    if (teaching.userId !== ctx.user.id && ctx.user.role !== 'admin') {
      throw new ApiError(403, '只能删除自己的习作。', 'forbidden');
    }
    teaching.status = 'hidden';
    if (teaching.image) deleteImage(teaching.image);
    ctx.store.audit(ctx.user, 'teaching_delete', 'teaching', teaching.id, `删除习作《${teaching.title}》`, ctx.ip);
    ctx.store.save();
    return { ok: true };
  });
}

module.exports = { registerTeachingRoutes };
