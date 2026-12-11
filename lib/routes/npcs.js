'use strict';

const crypto = require('node:crypto');
const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { hashPassword } = require('../passwords');
const { nowIso } = require('../time');
const validate = require('../validate');
const {
  findUsernameConflict,
  findNicknameConflict,
  identityMessage,
  nameKey,
} = require('../identity');
const { removeUserEverywhere } = require('../expel');

function npcView(user) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    status: user.status,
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
      const username = validate.username(ctx.body.username);
      const nickname = validate.nickname(ctx.body.nickname);
      const password = validate.password(ctx.body.password);
      if (nameKey(username) === nameKey(nickname)) {
        throw new ApiError(400, 'NPC 昵称不能与账号相同。', 'nickname_same');
      }
      const usernameConflict = findUsernameConflict(ctx.store, username);
      if (usernameConflict) throw new ApiError(409, identityMessage('username', usernameConflict), 'username_exists');
      const nicknameConflict = findNicknameConflict(ctx.store, nickname);
      if (nicknameConflict) throw new ApiError(409, identityMessage('nickname', nicknameConflict), 'nickname_exists');
      const { salt, hash } = hashPassword(password);
      const user = {
        id: ctx.store.nextId('u'),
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
      ctx.store.audit(ctx.user, 'npc_create', 'user', user.id, `创建 NPC：@${username}（${nickname}）`, ctx.ip);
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
      if (ctx.body.password) {
        const password = validate.password(ctx.body.password);
        const { salt, hash } = hashPassword(password);
        target.passwordSalt = salt;
        target.passwordHash = hash;
      }
      ctx.store.audit(ctx.user, 'npc_update', 'user', target.id, `更新 NPC：@${target.username}`, ctx.ip);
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
}

module.exports = { registerNpcRoutes };
