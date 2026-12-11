'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { publicUser } = require('../auth');
const { nowIso, dayKey } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');

function ownerUser(store) {
  return (
    store.db.users.find((user) => user.role === 'admin') ||
    store.userById('u_admin') ||
    null
  );
}

function registerWorshipRoutes() {
  get(
    '/api/worship',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const owner = ownerUser(ctx.store);
      const today = dayKey();
      const usedToday = ctx.store.db.worshipMessages.some(
        (item) => item.userId === ctx.user.id && item.day === today,
      );
      return {
        ok: true,
        owner: owner ? publicUser(owner, ctx.user) : null,
        usedToday,
        canMessage: Boolean(owner) && !usedToday,
      };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/worship/message',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const owner = ownerUser(ctx.store);
      if (!owner) throw new ApiError(404, '屿主账号不存在。', 'not_found');
      if (owner.id === ctx.user.id) throw new ApiError(400, '屿主不需要向自己朝拜。', 'self');
      const today = dayKey();
      const used = ctx.store.db.worshipMessages.find(
        (item) => item.userId === ctx.user.id && item.day === today,
      );
      if (used) throw new ApiError(429, '今天已经递过话了，明天再来。', 'daily_limit');
      const bucket = rateLimit.check(`worship:${ctx.user.id}`, 3, 24 * 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '今天递话太频繁了。', 'rate_limit');
      const content = validate.text(ctx.body.content, { min: 1, max: 1000, label: '话', required: true });
      const message = {
        id: ctx.store.nextId('msg'),
        fromId: ctx.user.id,
        toId: owner.id,
        content,
        createdAt: nowIso(),
        readAt: null,
        worship: true,
      };
      ctx.store.db.messages.push(message);
      ctx.store.db.worshipMessages.push({
        id: ctx.store.nextId('ws'),
        userId: ctx.user.id,
        day: today,
        content,
        messageId: message.id,
        createdAt: message.createdAt,
      });
      ctx.store.addNotification(
        owner.id,
        'worship_message',
        '有人向你朝拜',
        `${ctx.user.nickname} 在朝拜后留下了一句话。`,
        `#/messages/${ctx.user.id}`,
      );
      ctx.store.audit(ctx.user, 'worship_message', 'user', ctx.user.id, `向屿主递话`, ctx.ip);
      ctx.store.save();
      return { ok: true, usedToday: true };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );
}

module.exports = { registerWorshipRoutes };
