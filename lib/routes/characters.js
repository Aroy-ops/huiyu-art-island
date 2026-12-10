'use strict';

const { get, post } = require('../router');
const { normalizeCharacterLines } = require('../characters');

function registerCharacterRoutes() {
  get(
    '/api/characters',
    async (ctx) => ({ ok: true, characters: ctx.store.settings.characterLines }),
    { public: true },
  );

  post(
    '/api/admin/characters',
    async (ctx) => {
      const characters = normalizeCharacterLines(ctx.body.characters);
      ctx.store.settings.characterLines = characters;
      ctx.store.audit(ctx.user, 'settings_characters', 'settings', 'characters', '修改角色台词', ctx.ip);
      ctx.store.save();
      return { ok: true, characters };
    },
    { roles: ['admin'] },
  );
}

module.exports = { registerCharacterRoutes };
