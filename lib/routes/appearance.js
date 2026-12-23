'use strict';

const { get, post } = require('../router');
const { normalizeAppearance } = require('../appearance');
const { saveImage } = require('../images');

function registerAppearanceRoutes() {
  get(
    '/api/appearance',
    async (ctx) => ({ ok: true, appearance: ctx.store.settings.appearance }),
    { public: true, allowBanned: true },
  );

  post(
    '/api/admin/appearance',
    async (ctx) => {
      const input = { ...(ctx.body.appearance || {}) };
      if (input.heroImage && String(input.heroImage).startsWith('data:')) {
        input.heroImage = saveImage(input.heroImage, 'hero');
      }
      if (input.logo && String(input.logo).startsWith('data:')) {
        input.logo = saveImage(input.logo, 'logo');
      }
      const next = normalizeAppearance(input);
      ctx.store.settings.appearance = next;
      ctx.store.audit(ctx.user, 'settings_appearance', 'settings', 'appearance', '修改站点外观', ctx.ip);
      ctx.store.save();
      return { ok: true, appearance: next };
    },
    { roles: ['admin'] },
  );
}

module.exports = { registerAppearanceRoutes };
