'use strict';

const { ApiError, sendJson } = require('./http');
const { userFromRequest, trackIp } = require('./auth');
const domain = require('./domain');

const routes = [];

function route(method, pattern, handler, options = {}) {
  const keys = [];
  const regex = new RegExp(
    `^${pattern
      .split('/')
      .map((part) => {
        if (part.startsWith(':')) {
          keys.push(part.slice(1));
          return '([^/]+)';
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/')}/?$`,
  );
  routes.push({ method, regex, keys, handler, options });
}

function get(pattern, handler, options) {
  route('GET', pattern, handler, options);
}
function post(pattern, handler, options) {
  route('POST', pattern, handler, options);
}
function patch(pattern, handler, options) {
  route('PATCH', pattern, handler, options);
}
function del(pattern, handler, options) {
  route('DELETE', pattern, handler, options);
}

async function dispatch(ctx) {
  let pathMatched = false;
  for (const entry of routes) {
    if (entry.method !== ctx.req.method) continue;
    const match = entry.regex.exec(ctx.pathname);
    if (!match) continue;
    pathMatched = true;
    ctx.params = {};
    entry.keys.forEach((key, index) => {
      ctx.params[key] = decodeURIComponent(match[index + 1]);
    });
    const options = entry.options || {};
    if (!options.public) {
      const user = userFromRequest(ctx.store, ctx.req);
      if (!user) throw new ApiError(401, '请先登录。', 'unauthorized');
      if (user.status !== 'active') {
        throw new ApiError(403, user.bannedReason || '账号已被限制。', 'banned');
      }
      ctx.user = user;
      // 十日淬炼是所有社区功能的前提；屿主不受限制。
      if (
        user.role !== 'admin' &&
        (ctx.pathname.startsWith('/api/admin') || ctx.pathname.startsWith('/api/review'))
      ) {
        const onboarding = domain.onboarding(ctx.store, user);
        if (!onboarding.canFull) {
          throw new ApiError(
            403,
            `再通过 ${onboarding.fullRemaining} 天打卡（累计 10 天）后才能使用管理/审核功能。`,
            'onboarding_full',
          );
        }
      }
      if (options.roles && !options.roles.includes(user.role)) {
        throw new ApiError(403, '你没有权限进行这个操作。', 'forbidden');
      }
      const guarded = await trackIp(ctx.store, user, ctx.req);
      if (guarded.banned) throw new ApiError(403, user.bannedReason, 'banned');
      if (guarded.changed) ctx.store.save();
    }
    return await entry.handler(ctx);
  }
  if (!pathMatched) throw new ApiError(404, '接口不存在。', 'not_found');
}

function mount(app) {
  app.routes = routes;
  app.dispatch = dispatch;
}

module.exports = { route, get, post, patch, del, dispatch, sendJson };
