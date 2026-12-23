'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { publicUser } = require('../auth');
const { nowIso, dayKey } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');
const { saveImage, saveVideo } = require('../images');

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
      const privileged = ['lord', 'chancellor'].includes(ctx.user.role);
      const usedCount = ctx.store.db.worshipMessages.filter(
        (item) => item.userId === ctx.user.id && item.day === today,
      ).length;
      const limit = privileged ? null : 3;
      const canMessage = Boolean(owner) && (privileged || usedCount < limit);
      return {
        ok: true,
        owner: owner ? publicUser(owner, ctx.user) : null,
        usedToday: !privileged && usedCount >= 3,
        usedCount,
        limit,
        unlimited: privileged,
        canMessage,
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
      const privileged = ['lord', 'chancellor'].includes(ctx.user.role);
      const usedCount = ctx.store.db.worshipMessages.filter(
        (item) => item.userId === ctx.user.id && item.day === today,
      ).length;
      if (!privileged && usedCount >= 3) {
        throw new ApiError(429, '今天已经递过三次话了，明天再来。', 'daily_limit');
      }
      if (!privileged) {
        const bucket = rateLimit.check(`worship:${ctx.user.id}`, 3, 24 * 60 * 60 * 1000);
        if (!bucket.allowed) throw new ApiError(429, '今天递话太频繁了。', 'rate_limit');
      }
      const hasImage = Boolean(ctx.body.image);
      const hasVideo = Boolean(ctx.body.video);
      if (hasImage && hasVideo) throw new ApiError(400, '一条消息只能发送一种附件。', 'media_single');
      const hasContent = Boolean(String(ctx.body.content || '').trim());
      if (!hasContent && !hasImage && !hasVideo) {
        throw new ApiError(400, '写一句话，或选择图片 / 视频。', 'message_required');
      }
      const content = validate.text(ctx.body.content, { max: 1000, label: '话' });
      const image = hasImage ? saveImage(ctx.body.image, 'worship-message') : '';
      const video = hasVideo ? saveVideo(ctx.body.video, 'worship-video') : '';
      const message = {
        id: ctx.store.nextId('msg'),
        fromId: ctx.user.id,
        toId: owner.id,
        content,
        image,
        video,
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
      return {
        ok: true,
        usedToday: !privileged && usedCount + 1 >= 3,
        usedCount: usedCount + 1,
        limit: privileged ? null : 3,
        unlimited: privileged,
      };
    },
    { roles: ['member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );
}

module.exports = { registerWorshipRoutes };
