'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { hashPassword } = require('../passwords');
const { parseCookies } = require('../http');
const { SESSION_COOKIE } = require('../auth');
const { nowIso } = require('../time');
const validate = require('../validate');
const { findNicknameConflict, identityMessage } = require('../identity');
const { removeUserEverywhere } = require('../expel');

function npcView(user) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    status: user.status,
    isNpc: true,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function registerNpcRoutes() {
  get(
    '/api/admin/npcs',
    async (ctx) => ({
      ok: true,
      npcs: ctx.store.db.users.filter((user) => user.isNpc).map(npcView),
    }),
    { roles: ['admin'] },
  );

  post(
    '/api/admin/npcs',
    async (ctx) => {
      const nickname = validate.nickname(ctx.body.nickname);
      const nicknameConflict = findNicknameConflict(ctx.store, nickname);
      if (nicknameConflict) throw new ApiError(409, identityMessage('nickname', nicknameConflict), 'nickname_exists');
      const id = ctx.store.nextId('u');
      const username = `npc_${id.replace(/[^a-z0-9]/gi, '')}`;
      const { salt, hash } = hashPassword(crypto.randomBytes(24).toString('hex'));
      const user = {
        id,
        username,
        nickname,
        phone: '',
        bio: '',
        passwordSalt: salt,
        passwordHash: hash,
        role: 'member',
        status: 'active',
        createdAt: nowIso(),
        formalAt: nowIso(),
        lastLoginAt: null,
        lastIp: '',
        ipEvents: [],
        hue: crypto.randomInt(0, 360),
        demo: false,
        isNpc: true,
        npcOwnerId: ctx.user.id,
        allowMessages: true,
        nicknameHistory: [],
        bannedReason: '',
        bannedAt: null,
      };
      ctx.store.db.users.push(user);
      ctx.store.audit(ctx.user, 'npc_create', 'user', user.id, `创建 NPC：${nickname}`, ctx.ip);
      ctx.store.save();
      return { ok: true, npc: npcView(user) };
    },
    { roles: ['admin'] },
  );

  patch(
    '/api/admin/npcs/:id',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target || !target.isNpc) throw new ApiError(404, '这个 NPC 不存在。', 'not_found');
      if (ctx.body.nickname !== undefined) {
        const nickname = validate.nickname(ctx.body.nickname);
        const conflict = findNicknameConflict(ctx.store, nickname, { excludeId: target.id });
        if (conflict) throw new ApiError(409, identityMessage('nickname', conflict), 'nickname_exists');
        target.nickname = nickname;
      }
      ctx.store.audit(ctx.user, 'npc_update', 'user', target.id, `更新 NPC：${target.nickname}`, ctx.ip);
      ctx.store.save();
      return { ok: true, npc: npcView(target) };
    },
    { roles: ['admin'] },
  );

  del(
    '/api/admin/npcs/:id',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target || !target.isNpc) throw new ApiError(404, '这个 NPC 不存在。', 'not_found');
      removeUserEverywhere(ctx.store, target);
      ctx.store.audit(ctx.user, 'npc_delete', 'user', target.id, `删除 NPC：@${target.username}`, ctx.ip);
      ctx.store.save();
      return { ok: true };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/admin/npcs/:id/act',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target || !target.isNpc) throw new ApiError(404, '这个 NPC 不存在。', 'not_found');
      const cookies = parseCookies(ctx.req.headers.cookie);
      const session = ctx.store.db.sessions[cookies[SESSION_COOKIE]];
      if (!session) throw new ApiError(401, '登录会话已失效。', 'unauthorized');
      session.actAsNpcId = target.id;
      ctx.store.save();
      return { ok: true, npc: npcView(target) };
    },
    { roles: ['admin'] },
  );

  post('/api/npcs/stop-acting', async (ctx) => {
    const cookies = parseCookies(ctx.req.headers.cookie);
    const session = ctx.store.db.sessions[cookies[SESSION_COOKIE]];
    if (!session) throw new ApiError(401, '登录会话已失效。', 'unauthorized');
    delete session.actAsNpcId;
    ctx.store.save();
    return { ok: true };
  });
}

module.exports = { registerNpcRoutes };
