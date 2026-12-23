'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { saveImage, deleteImage } = require('../images');
const { nowIso, dayKey } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const domain = require('../domain');
const { requireLevel } = require('../access');
const { hasRole, hasAnyRole, canAutoApprove } = require('../roles');
const { userFromRequest } = require('../auth');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function registerEventRoutes() {
  get(
    '/api/events',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const events = ctx.store.db.events
        .filter((event) => event.status === 'approved')
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .map((event) => domain.serializeEvent(ctx.store, event));
      return { ok: true, events, today: dayKey() };
    },
    { public: true },
  );

  get(
    '/api/events/:id',
    async (ctx) => {
      const event = ctx.store.db.events.find((item) => item.id === ctx.params.id);
      if (!event) throw new ApiError(404, '这个活动不存在。', 'not_found');
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const canSee =
        event.status === 'approved' ||
        (viewer && (viewer.id === event.createdBy || hasAnyRole(viewer, ['admin', 'moderator'])));
      if (!canSee) throw new ApiError(404, '这个活动不存在。', 'not_found');
      return { ok: true, event: domain.serializeEvent(ctx.store, event, viewer) };
    },
    { public: true },
  );

  get('/api/my/events', async (ctx) => {
    const events = ctx.store.db.events
      .filter((event) => event.createdBy === ctx.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((event) => domain.serializeEvent(ctx.store, event, ctx.user));
    return { ok: true, events };
  });

  post(
    '/api/events',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const bucket = rateLimit.check(`event:${ctx.user.id}`, 5, 24 * 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '活动申请太频繁了，请明天再试。', 'rate_limit');
      const title = validate.text(ctx.body.title, { min: 2, max: 60, label: '活动名', required: true });
      const description = validate.text(ctx.body.description, { min: 10, max: 2000, label: '活动说明', required: true });
      const startDate = String(ctx.body.startDate || '');
      const endDate = String(ctx.body.endDate || '');
      if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) {
        throw new ApiError(400, '请填写正确的活动起止日期。', 'date');
      }
      if (endDate < startDate) throw new ApiError(400, '结束日期不能早于开始日期。', 'date');
      if (endDate < dayKey()) throw new ApiError(400, '结束日期不能早于今天。', 'date');
      if (startDate > endDate) throw new ApiError(400, '活动日期不正确。', 'date');
      const cover = ctx.body.cover ? saveImage(ctx.body.cover, 'event') : '';
      const autoApproved = canAutoApprove(ctx.user);
      const event = {
        id: ctx.store.nextId('ev'),
        title,
        description,
        cover,
        startDate,
        endDate,
        status: autoApproved ? 'approved' : 'pending',
        createdBy: ctx.user.id,
        reviewedBy: autoApproved ? ctx.user.id : null,
        reviewerName: autoApproved ? ctx.user.nickname : '',
        reviewNote: '',
        createdAt: nowIso(),
        reviewedAt: autoApproved ? nowIso() : null,
      };
      ctx.store.db.events.push(event);
      if (!autoApproved) {
        ctx.store.addNotification(
          'u_admin',
          'event_pending',
          '有新的活动申请',
          `${ctx.user.nickname} 申请举办「${title}」。`,
          '#/review?tab=events',
        );
      }
      ctx.store.audit(
        ctx.user,
        'event_apply',
        'event',
        event.id,
        autoApproved ? `发布活动「${title}」并免审公开` : `申请活动「${title}」`,
        ctx.ip,
      );
      ctx.store.save();
      return { ok: true, event: domain.serializeEvent(ctx.store, event, ctx.user) };
    },
  );

  del('/api/events/:id', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'community');
    const event = ctx.store.db.events.find((item) => item.id === ctx.params.id);
    if (!event) throw new ApiError(404, '这个活动不存在。', 'not_found');
    const canDelete =
      event.createdBy === ctx.user.id || ['admin', 'chancellor', 'lord'].includes(ctx.user.role);
    if (!canDelete) throw new ApiError(403, '只有发起人、封臣、宰相或屿主可以删除活动。', 'forbidden');
    if (event.cover) deleteImage(event.cover);
    ctx.store.db.events = ctx.store.db.events.filter((item) => item.id !== event.id);
    ctx.store.audit(ctx.user, 'event_delete', 'event', event.id, `删除活动「${event.title}」`, ctx.ip);
    ctx.store.save();
    return { ok: true };
  });
}

module.exports = { registerEventRoutes };
