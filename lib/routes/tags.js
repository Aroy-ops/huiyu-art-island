'use strict';

const { ApiError } = require('../http');
const { get, post, del } = require('../router');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const domain = require('../domain');
const { normalizeTagName, findTag, ensureTag, listTags, tagUseCount } = require('../tags');
const { userFromRequest } = require('../auth');
const { requireLevel } = require('../access');

function registerTagRoutes() {
  get(
    '/api/tags',
    async (ctx) => {
      return { ok: true, tags: listTags(ctx.store) };
    },
    { public: true },
  );

  get(
    '/api/tags/:name',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'community');
      const name = normalizeTagName(ctx.params.name);
      const tag = findTag(ctx.store, name);
      if (!tag) throw new ApiError(404, '这个标签还不存在。', 'not_found');
      const posts = ctx.store.db.posts
        .filter((item) => {
          if (item.status !== 'approved') return false;
          const author = ctx.store.userById(item.userId);
          if (author && author.hideWorks) return false;
          if (!domain.canViewPost(ctx.store, viewer, item)) return false;
          return (item.tags || []).some((value) => String(value).toLowerCase() === tag.name.toLowerCase());
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 48)
        .map((item) => domain.serializePost(ctx.store, item, viewer));
      const creator = tag.createdBy ? ctx.store.userById(tag.createdBy) : null;
      return {
        ok: true,
        tag: {
          ...tag,
          count: tagUseCount(ctx.store, tag.name),
          creator: creator ? { id: creator.id, nickname: creator.nickname } : null,
        },
        posts,
      };
    },
    { public: true },
  );

  post(
    '/api/tags',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'community');
      const bucket = rateLimit.check(`tag:${ctx.user.id}`, 20, 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '创建太频繁了，请稍后再试。', 'rate_limit');
      const name = normalizeTagName(ctx.body.name);
      if (name.length < 1) throw new ApiError(400, '请填写标签名。', 'name');
      if (name.length > 24) throw new ApiError(400, '标签名不能超过 24 个字符。', 'name');
      if (findTag(ctx.store, name)) throw new ApiError(409, '这个标签已经存在了。', 'tag_exists');
      const description = validate.text(ctx.body.description, { max: 120, label: '标签说明' });
      const tag = ensureTag(ctx.store, name, ctx.user.id);
      tag.description = description;
      ctx.store.audit(ctx.user, 'tag_create', 'tag', tag.id, `建立标签「${tag.name}」`, ctx.ip);
      ctx.store.save();
      return { ok: true, tag: { ...tag, count: 0 } };
    },
  );

  del(
    '/api/tags/:id',
    async (ctx) => {
      if (ctx.user.role !== 'admin') throw new ApiError(403, '只有屿主可以删除标签。', 'forbidden');
      const tag = ctx.store.db.tags.find((item) => item.id === ctx.params.id);
      if (!tag) throw new ApiError(404, '标签不存在。', 'not_found');
      ctx.store.db.tags = ctx.store.db.tags.filter((item) => item.id !== tag.id);
      ctx.store.audit(ctx.user, 'tag_delete', 'tag', tag.id, `删除标签「${tag.name}」`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '标签已删除，作品上的文字标签会保留。' };
    },
    { roles: ['admin'] },
  );
}

module.exports = { registerTagRoutes };
