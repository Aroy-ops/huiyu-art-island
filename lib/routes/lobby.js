'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const { publicUser } = require('../auth');
const { saveImage, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const domain = require('../domain');

function approvedDays(store, user) {
  return domain.approvedCheckinCount(store, user);
}

function requireLobby(store, user) {
  if (!user) throw new ApiError(401, '请先登录。', 'login_required');
  if (user.role === 'admin' || user.isNpc || user.pardoned) return;
  const approved = approvedDays(store, user);
  if (approved < 2) {
    throw new ApiError(
      403,
      `聊天大厅需要先完成 2 天审核通过的打卡，你还差 ${2 - approved} 天。`,
      'lobby_locked',
    );
  }
}

function registerLobbyRoutes() {
  get('/api/lobby/unread', async (ctx) => {
    requireLobby(ctx.store, ctx.user);
    return { ok: true, count: domain.lobbyUnreadCount(ctx.store, ctx.user) };
  });

  get('/api/lobby', async (ctx) => {
    requireLobby(ctx.store, ctx.user);
    const messages = ctx.store.db.lobbyMessages
      .slice(-100)
      .map((message) => {
        const author = ctx.store.userById(message.userId);
        return {
          id: message.id,
          content: message.content,
          image: message.image || '',
          createdAt: message.createdAt,
          mine: message.userId === ctx.user.id,
          canDelete:
            message.userId === ctx.user.id ||
            ['admin', 'chancellor'].includes(ctx.user.role),
          author: author ? publicUser(author, ctx.user) : null,
        };
      });
    ctx.user.lobbyReadAt = nowIso();
    ctx.store.save();
    return {
      ok: true,
      messages,
      approved: approvedDays(ctx.store, ctx.user),
    };
  });

  post('/api/lobby', async (ctx) => {
    requireLobby(ctx.store, ctx.user);
    const bucket = rateLimit.check(`lobby:${ctx.user.id}`, 30, 10 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '大厅发言太频繁了。', 'rate_limit');
    const content = validate.text(ctx.body.content, { max: 500, label: '消息' });
    const image = ctx.body.image ? saveImage(ctx.body.image, 'lobby') : '';
    if (!content && !image) throw new ApiError(400, '写一句话或放一张图。', 'empty');
    const message = {
      id: ctx.store.nextId('lm'),
      userId: ctx.user.id,
      content,
      image,
      createdAt: nowIso(),
    };
    ctx.store.db.lobbyMessages.push(message);
    if (ctx.store.db.lobbyMessages.length > 500) {
      ctx.store.db.lobbyMessages.splice(0, ctx.store.db.lobbyMessages.length - 500);
    }
    ctx.user.lobbyReadAt = nowIso();
    ctx.store.save();
    return { ok: true, message: serializeLobby(ctx.store, ctx.user, message) };
  });

  del('/api/lobby/:id', async (ctx) => {
    requireLobby(ctx.store, ctx.user);
    const message = ctx.store.db.lobbyMessages.find((item) => item.id === ctx.params.id);
    if (!message) throw new ApiError(404, '这条消息不存在。', 'not_found');
    if (message.userId !== ctx.user.id && !['admin', 'chancellor'].includes(ctx.user.role)) {
      throw new ApiError(403, '只能撤回自己的消息。', 'forbidden');
    }
    if (message.image) deleteImage(message.image);
    ctx.store.db.lobbyMessages = ctx.store.db.lobbyMessages.filter(
      (item) => item.id !== message.id,
    );
    ctx.store.save();
    return { ok: true };
  });
}

function serializeLobby(store, viewer, message) {
  const author = store.userById(message.userId);
  return {
    id: message.id,
    content: message.content,
    image: message.image || '',
    createdAt: message.createdAt,
    mine: message.userId === viewer.id,
    canDelete:
      message.userId === viewer.id || ['admin', 'chancellor'].includes(viewer.role),
    author: author ? publicUser(author, viewer) : null,
  };
}

module.exports = { registerLobbyRoutes, requireLobby };
