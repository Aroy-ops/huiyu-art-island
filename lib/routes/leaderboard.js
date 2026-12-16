'use strict';

const { get } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { requireLevel } = require('../access');
const domain = require('../domain');

function periodStart(period) {
  const now = Date.now();
  if (period === 'month') {
    const date = new Date(now);
    return new Date(date.getFullYear(), date.getMonth(), 1).toISOString();
  }
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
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
