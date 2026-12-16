'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { nowIso } = require('../time');
const validate = require('../validate');

const MANAGERS = ['admin', 'chancellor'];

function serialize(store, item) {
  const author = store.userById(item.authorId);
  return {
    id: item.id,
    title: item.title,
    content: item.content,
    active: Boolean(item.active),
    createdAt: item.createdAt,
    cancelledAt: item.cancelledAt || null,
    author: author ? publicUser(author) : null,
  };
}

function registerAnnouncementRoutes() {
  get(
    '/api/announcements/active',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      const active = ctx.store.db.announcements
        .find((item) => item.active);
      if (!active) return { ok: true, announcement: null };
      if (viewer && (active.dismissedBy || []).includes(viewer.id)) {
        return { ok: true, announcement: null };
      }
      return { ok: true, announcement: serialize(ctx.store, active) };
    },
    { public: true },
  );

  get(
    '/api/announcements',
    async (ctx) => {
      if (!MANAGERS.includes(ctx.user.role)) {
        throw new ApiError(403, '只有屿主和宰相可以管理公告。', 'forbidden');
      }
      const list = ctx.store.db.announcements
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => serialize(ctx.store, item));
      return {
        ok: true,
        active: list.find((item) => item.active) || null,
        list,
      };
    },
    { roles: MANAGERS },
  );

  post(
    '/api/announcements',
    async (ctx) => {
      if (!MANAGERS.includes(ctx.user.role)) {
        throw new ApiError(403, '只有屿主和宰相可以发布公告。', 'forbidden');
      }
      const title = validate.text(ctx.body.title, { min: 1, max: 80, label: '公告标题', required: true });
      const content = validate.text(ctx.body.content, { min: 1, max: 5000, label: '公告内容', required: true });
      const timestamp = nowIso();
      for (const item of ctx.store.db.announcements) {
        if (item.active) {
          item.active = false;
          item.cancelledAt = timestamp;
          item.cancelledBy = ctx.user.id;
        }
      }
      const announcement = {
        id: ctx.store.nextId('an'),
        title,
        content,
        authorId: ctx.user.id,
        active: true,
        dismissedBy: [],
        createdAt: timestamp,
      };
      ctx.store.db.announcements.push(announcement);
      ctx.store.audit(ctx.user, 'announcement_create', 'announcement', announcement.id, `发布公告《${title}》`, ctx.ip);
      ctx.store.save();
      return { ok: true, announcement: serialize(ctx.store, announcement) };
    },
    { roles: MANAGERS },
  );

  post(
    '/api/announcements/:id/dismiss',
    async (ctx) => {
      const item = ctx.store.db.announcements.find((announcement) => announcement.id === ctx.params.id);
      if (!item || !item.active) throw new ApiError(404, '这条公告已不存在。', 'not_found');
      item.dismissedBy = Array.isArray(item.dismissedBy) ? item.dismissedBy : [];
      if (!item.dismissedBy.includes(ctx.user.id)) item.dismissedBy.push(ctx.user.id);
      ctx.store.save();
      return { ok: true };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  del(
    '/api/announcements/:id',
    async (ctx) => {
      if (!MANAGERS.includes(ctx.user.role)) {
        throw new ApiError(403, '只有屿主和宰相可以取消公告。', 'forbidden');
      }
      const item = ctx.store.db.announcements.find((announcement) => announcement.id === ctx.params.id);
      if (!item) throw new ApiError(404, '这条公告不存在。', 'not_found');
      item.active = false;
      item.cancelledAt = nowIso();
      item.cancelledBy = ctx.user.id;
      ctx.store.audit(ctx.user, 'announcement_cancel', 'announcement', item.id, `取消公告《${item.title}》`, ctx.ip);
      ctx.store.save();
      return { ok: true };
    },
    { roles: MANAGERS },
  );
}

module.exports = { registerAnnouncementRoutes };
