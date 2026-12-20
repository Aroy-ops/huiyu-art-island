'use strict';

const { get } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { requireLevel } = require('../access');
const domain = require('../domain');

function periodStart(period) {
  // 站点按 Asia/Shanghai 的自然日 / 自然月统计。
  const offset = 8 * 60 * 60 * 1000;
  const local = new Date(Date.now() + offset);
  if (period === 'month') {
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset).toISOString();
  }
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset).toISOString();
}

function registerLeaderboardRoutes() {
  get(
    '/api/leaderboard',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      const period = ctx.query.get('period') === 'month' ? 'month' : 'day';
      const start = periodStart(period);
      const likes = ctx.store.db.likes.filter(
        (like) => like.targetType === 'post' && like.createdAt >= start,
      );
      const counts = new Map();
      for (const like of likes) counts.set(like.targetId, (counts.get(like.targetId) || 0) + 1);
      const posts = [...counts.entries()]
        .map(([postId, count]) => {
          const post = ctx.store.postById(postId);
          if (!post || post.status !== 'approved') return null;
          const author = ctx.store.userById(post.userId);
          if (!author || author.hideWorks) return null;
          if (!domain.canViewPost(ctx.store, viewer, post)) return null;
          return {
            id: post.id,
            title: post.title,
            image: post.image,
            category: post.category,
            likeCount: count,
            author: publicUser(author, viewer),
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.likeCount - a.likeCount || b.id.localeCompare(a.id))
        .slice(0, 10)
        .map((item, index) => ({ ...item, rank: index + 1 }));
      return { ok: true, period, start, items: posts };
    },
    { public: true },
  );
}

module.exports = { registerLeaderboardRoutes };
