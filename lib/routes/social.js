'use strict';

const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, saveVideo, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const domain = require('../domain');
const { requireLevel } = require('../access');
const { hasRole, hasAnyRole } = require('../roles');

const REPORT_REASONS = new Set(['ai', 'repost', 'screenshot', 'harassment', 'other']);

function blockedBetween(store, a, b) {
  if (!a || !b || a === b) return false;
  return store.db.blocks.some(
    (block) =>
      (block.userId === a && block.blockedId === b) || (block.userId === b && block.blockedId === a),
  );
}

function requirePostVisible(store, viewer, post) {
  const author = store.userById(post.userId);
  if (
    author &&
    author.hideWorks &&
    (!viewer || (viewer.id !== author.id && !hasAnyRole(viewer, ['admin', 'moderator'])))
  ) {
    throw new ApiError(404, '这幅作品已隐藏。', 'not_found');
  }
  if (!domain.canViewPost(store, viewer, post)) {
    throw new ApiError(404, '这幅作品不存在。', 'not_found');
  }
}

function drawingLinkedIds(store, userId) {
  const linked = new Set();
  for (const drawing of store.db.drawings || []) {
    if (drawing.status !== 'drawn' || !drawing.winnerId) continue;
    if (drawing.userId === userId) linked.add(drawing.winnerId);
    if (drawing.winnerId === userId) linked.add(drawing.userId);
  }
  return linked;
}

function requireMessageAccess(store, user, otherId = null) {
  requireLevel(store, user, 'message');
}

function toggleLike(store, user, targetType, targetId) {
  const existing = store.db.likes.find(
    (like) =>
      like.userId === user.id &&
      like.targetType === targetType &&
      like.targetId === targetId,
  );
  if (existing) {
    store.db.likes = store.db.likes.filter((like) => like.id !== existing.id);
    return {
      liked: false,
      count: domain.likeCount(store, targetType, targetId),
    };
  }
  store.db.likes.push({
    id: store.nextId('lk'),
    userId: user.id,
    targetType,
    targetId,
    createdAt: nowIso(),
  });
  return {
    liked: true,
    count: domain.likeCount(store, targetType, targetId),
  };
}

function miniUser(user) {
  if (!user) return { id: '', username: '', nickname: '已注销', hue: 14, avatar: '', role: 'member' };
  return {
    id: user.id,
    username: '',
    nickname: user.nickname,
    hue: user.hue || 14,
    avatar: user.avatar || '',
    role: user.role,
    positions: Array.isArray(user.positions) ? user.positions.slice() : [],
  };
}

function registerSocialRoutes() {
  /* ---------------- 收藏 ---------------- */
  post(
    '/api/posts/:id/favorite',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const post = ctx.store.postById(ctx.params.id);
      if (!post || post.status !== 'approved') throw new ApiError(404, '这幅作品不存在。', 'not_found');
      requirePostVisible(ctx.store, ctx.user, post);
      const existing = ctx.store.db.favorites.find(
        (favorite) => favorite.postId === post.id && favorite.userId === ctx.user.id,
      );
      let favorited;
      if (existing) {
        ctx.store.db.favorites = ctx.store.db.favorites.filter((favorite) => favorite.id !== existing.id);
        favorited = false;
      } else {
        ctx.store.db.favorites.push({
          id: ctx.store.nextId('f'),
          userId: ctx.user.id,
          postId: post.id,
          createdAt: nowIso(),
        });
        favorited = true;
        if (post.userId !== ctx.user.id) {
          ctx.store.addNotification(
            post.userId,
            'favorite',
            '有人收藏了你的作品',
            `${ctx.user.nickname} 收藏了《${post.title}》。`,
            `#/work/${post.id}`,
          );
        }
      }
      ctx.store.save();
      return { ok: true, favorited, count: domain.favoriteCount(ctx.store, post.id) };
    },
  );

  get('/api/my/favorites', async (ctx) => {
    const favorites = ctx.store.db.favorites
      .filter((favorite) => favorite.userId === ctx.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((favorite) => ctx.store.postById(favorite.postId))
      .filter((post) => post && post.status === 'approved')
      .map((post) => domain.serializePost(ctx.store, post, ctx.user));
    return { ok: true, posts: favorites, total: favorites.length };
  });

  get('/api/my/likes', async (ctx) => {
    const likedPosts = ctx.store.db.likes
      .filter((like) => like.userId === ctx.user.id && like.targetType === 'post')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((like) => ctx.store.postById(like.targetId))
      .filter((post) => post && post.status === 'approved')
      .map((post) => domain.serializePost(ctx.store, post, ctx.user));
    return { ok: true, posts: likedPosts, total: likedPosts.length };
  });

  /* ---------------- 评论 ---------------- */
  get(
    '/api/posts/:id/comments',
    async (ctx) => {
      const post = ctx.store.postById(ctx.params.id);
      if (!post || post.status !== 'approved') throw new ApiError(404, '这幅作品不存在。', 'not_found');
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      requirePostVisible(ctx.store, viewer, post);
      const sort = ctx.query.get('sort') === 'new' ? 'new' : 'hot';
      const all = ctx.store.db.comments
        .filter((comment) => comment.postId === post.id && comment.status === 'visible')
        .filter((comment) => {
          if (!viewer) return true;
          if (comment.userId === viewer.id) return true;
          return !blockedBetween(ctx.store, viewer.id, comment.userId);
        })
        .map((comment) => domain.serializeComment(ctx.store, comment, viewer));
      const byId = new Map(all.map((comment) => [comment.id, comment]));
      const top = [];
      const replies = new Map();
      for (const comment of all) {
        const parent = comment.parentId ? byId.get(comment.parentId) : null;
        if (parent && parent.id !== comment.id) {
          if (!replies.has(parent.id)) replies.set(parent.id, []);
          replies.get(parent.id).push(comment);
        } else {
          top.push(comment);
        }
      }
      for (const [parentId, list] of replies) {
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const parent = byId.get(parentId);
        if (parent) {
          parent.replies = list;
          parent.replyCount = list.length;
        }
      }
      top.sort((a, b) => {
        if (sort === 'new') return b.createdAt.localeCompare(a.createdAt);
        if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
        return b.createdAt.localeCompare(a.createdAt);
      });
      for (const comment of top) {
        if (!comment.replies) {
          comment.replies = [];
          comment.replyCount = 0;
        }
      }
      return { ok: true, comments: top, total: all.length, sort };
    },
    { public: true },
  );

  post(
    '/api/posts/:id/comments',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'comment');
      const post = ctx.store.postById(ctx.params.id);
      if (!post || post.status !== 'approved') throw new ApiError(404, '这幅作品不存在。', 'not_found');
      requirePostVisible(ctx.store, ctx.user, post);
      if (blockedBetween(ctx.store, ctx.user.id, post.userId)) {
        throw new ApiError(403, '你与作者之间存在拉黑关系，暂时不能评论。', 'blocked');
      }
      const bucket = rateLimit.check(`comment:${ctx.user.id}`, 30, 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '评论太频繁了，休息一下。', 'rate_limit');
      const content = validate.text(ctx.body.content, { min: 1, max: 500, label: '评论', required: true });
      let parentId = null;
      let replyToId = null;
      let replyTarget = null;
      if (ctx.body.parentId) {
        const target = ctx.store.db.comments.find(
          (item) => item.id === String(ctx.body.parentId) && item.postId === post.id && item.status === 'visible',
        );
        if (!target) throw new ApiError(400, '要回复的评论不存在。', 'parent');
        replyTarget = target;
        replyToId = target.id;
        parentId = target.parentId || target.id;
      }
      const comment = {
        id: ctx.store.nextId('cm'),
        postId: post.id,
        userId: ctx.user.id,
        parentId,
        replyToId,
        content,
        status: 'visible',
        createdAt: nowIso(),
        hiddenAt: null,
        hiddenBy: null,
      };
      ctx.store.db.comments.push(comment);
      if (post.userId !== ctx.user.id && (!replyTarget || replyTarget.userId !== post.userId)) {
        ctx.store.addNotification(
          post.userId,
          'comment',
          '有新的评论',
          `${ctx.user.nickname} 评论了《${post.title}》：${content.slice(0, 60)}`,
          `#/work/${post.id}`,
        );
      }
      if (replyTarget && replyTarget.userId !== ctx.user.id) {
        ctx.store.addNotification(
          replyTarget.userId,
          'reply',
          '有人回复了你的评论',
          `${ctx.user.nickname} 回复了你：${content.slice(0, 60)}`,
          `#/work/${post.id}`,
        );
      }
      ctx.store.audit(ctx.user, 'comment_create', 'comment', comment.id, `评论《${post.title}》`, ctx.ip);
      ctx.store.save();
      return {
        ok: true,
        comment: domain.serializeComment(ctx.store, comment, ctx.user),
        count: domain.visibleCommentCount(ctx.store, post.id),
      };
    },
  );

  post('/api/posts/:id/like', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'like');
    const post = ctx.store.postById(ctx.params.id);
    if (!post || post.status !== 'approved') throw new ApiError(404, '这幅作品不存在。', 'not_found');
    requirePostVisible(ctx.store, ctx.user, post);
    const result = toggleLike(ctx.store, ctx.user, 'post', post.id);
    ctx.store.save();
    return { ok: true, ...result };
  });

  post('/api/comments/:id/like', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'like');
    const comment = ctx.store.db.comments.find((item) => item.id === ctx.params.id);
    if (!comment || comment.status !== 'visible') throw new ApiError(404, '评论不存在。', 'not_found');
    const commentPost = ctx.store.postById(comment.postId);
    if (commentPost) requirePostVisible(ctx.store, ctx.user, commentPost);
    const result = toggleLike(ctx.store, ctx.user, 'comment', comment.id);
    ctx.store.save();
    return { ok: true, ...result };
  });

  del('/api/comments/:id', async (ctx) => {
    const comment = ctx.store.db.comments.find((item) => item.id === ctx.params.id);
    if (!comment) throw new ApiError(404, '评论不存在。', 'not_found');
    const post = ctx.store.postById(comment.postId);
    const bestowal = comment.bestowalId
      ? ctx.store.db.bestowals.find((item) => item.id === comment.bestowalId)
      : null;
    const oc = comment.ocId
      ? ctx.store.db.ocs.find((item) => item.id === comment.ocId)
      : null;
    const canDelete =
      ctx.user.id === comment.userId ||
      ctx.user.role === 'admin' ||
      hasRole(ctx.user, 'moderator') ||
      (post && post.userId === ctx.user.id) ||
      (bestowal && bestowal.userId === ctx.user.id) ||
      (oc && oc.userId === ctx.user.id);
    if (!canDelete) throw new ApiError(403, '没有权限删除这条评论。', 'forbidden');
    comment.status = 'hidden';
    comment.hiddenAt = nowIso();
    comment.hiddenBy = ctx.user.id;
    for (const reply of ctx.store.db.comments) {
      if (reply.parentId === comment.id && reply.status === 'visible') {
        reply.status = 'hidden';
        reply.hiddenAt = nowIso();
        reply.hiddenBy = ctx.user.id;
      }
    }
    if (comment.userId !== ctx.user.id) {
      ctx.store.addNotification(
        comment.userId,
        'comment_removed',
        '一条评论被移除',
        '你的评论已被作者或审核团队移除。',
        oc ? `#/ocs/${oc.id}` : bestowal ? `#/bestowals/${bestowal.id}` : post ? `#/work/${post.id}` : '#/notifications',
      );
    }
    ctx.store.audit(ctx.user, 'comment_hide', 'comment', comment.id, '移除评论', ctx.ip);
    ctx.store.save();
    return {
      ok: true,
      count: oc
        ? domain.visibleOcCommentCount(ctx.store, oc.id)
        : bestowal
          ? domain.visibleBestowalCommentCount(ctx.store, bestowal.id)
          : post
            ? domain.visibleCommentCount(ctx.store, post.id)
            : 0,
    };
  });

  /* ---------------- 关注 ---------------- */
  post('/api/users/:id/follow', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'full');
    const target = ctx.store.userById(ctx.params.id);
    if (!target || target.status !== 'active') throw new ApiError(404, '这位岛民不存在。', 'not_found');
    if (target.id === ctx.user.id) throw new ApiError(400, '不能关注自己。', 'self');
    if (blockedBetween(ctx.store, ctx.user.id, target.id)) {
      throw new ApiError(403, '你们之间存在拉黑关系，不能关注。', 'blocked');
    }
    const existing = ctx.store.db.follows.find(
      (follow) => follow.followerId === ctx.user.id && follow.followingId === target.id,
    );
    if (existing) {
      ctx.store.db.follows = ctx.store.db.follows.filter((follow) => follow.id !== existing.id);
    } else {
      ctx.store.db.follows.push({
        id: ctx.store.nextId('fl'),
        followerId: ctx.user.id,
        followingId: target.id,
        createdAt: nowIso(),
      });
      ctx.store.addNotification(
        target.id,
        'follow',
        '有新的粉丝',
        `${ctx.user.nickname} 关注了你。`,
        `#/u/${ctx.user.id}`,
      );
    }
    ctx.store.audit(
      ctx.user,
      existing ? 'unfollow' : 'follow',
      'user',
      target.id,
      existing ? `取消关注 @${target.username}` : `关注 @${target.username}`,
      ctx.ip,
    );
    ctx.store.save();
    return {
      ok: true,
      following: !existing,
      followers: ctx.store.db.follows.filter((follow) => follow.followingId === target.id).length,
    };
  });

  get(
    '/api/users/:id/followers',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '这位岛民不存在。', 'not_found');
      const users = ctx.store.db.follows
        .filter((follow) => follow.followingId === target.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((follow) => ctx.store.userById(follow.followerId))
        .filter(Boolean)
        .map((user) => publicUser(user, viewer));
      return { ok: true, users, total: users.length };
    },
    { public: true },
  );

  get(
    '/api/users/:id/following',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '这位岛民不存在。', 'not_found');
      const users = ctx.store.db.follows
        .filter((follow) => follow.followerId === target.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((follow) => ctx.store.userById(follow.followingId))
        .filter(Boolean)
        .map((user) => publicUser(user, viewer));
      return { ok: true, users, total: users.length };
    },
    { public: true },
  );

  /* ---------------- 举报 ---------------- */
  post(
    '/api/reports',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'full');
      const targetType = validate.oneOf(ctx.body.targetType, ['post', 'comment', 'user'], '举报对象');
      const targetId = String(ctx.body.targetId || '');
      const reason = validate.oneOf(ctx.body.reason, [...REPORT_REASONS], '举报原因');
      const detail = validate.text(ctx.body.detail, { max: 500, label: '补充说明' });
      let target = null;
      if (targetType === 'post') target = ctx.store.postById(targetId);
      if (targetType === 'comment') target = ctx.store.db.comments.find((item) => item.id === targetId);
      if (targetType === 'user') target = ctx.store.userById(targetId);
      if (!target) throw new ApiError(404, '举报对象不存在。', 'not_found');
      if (targetType === 'user' && target.id === ctx.user.id) {
        throw new ApiError(400, '不能举报自己。', 'self');
      }
      const bucket = rateLimit.check(`report:${ctx.user.id}`, 10, 24 * 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '今天提交的举报太多了。', 'rate_limit');
      const duplicate = ctx.store.db.reports.find(
        (report) =>
          report.reporterId === ctx.user.id &&
          report.targetType === targetType &&
          report.targetId === targetId &&
          report.status === 'pending',
      );
      if (duplicate) throw new ApiError(409, '你已举报过这个对象，审核团队正在处理。', 'duplicate');
      const report = {
        id: ctx.store.nextId('rp'),
        reporterId: ctx.user.id,
        targetType,
        targetId,
        reason,
        detail,
        status: 'pending',
        createdAt: nowIso(),
        handledBy: null,
        handlerName: '',
        handleNote: '',
        handledAt: null,
      };
      ctx.store.db.reports.push(report);
      for (const reviewer of ctx.store.db.users.filter(
        (user) => hasRole(user, 'admin') && user.status === 'active',
      )) {
        ctx.store.addNotification(
          reviewer.id,
          'report_pending',
          '有新的举报',
          `一条${targetType === 'post' ? '作品' : targetType === 'comment' ? '评论' : '用户'}举报等待处理。`,
          '#/review?tab=reports',
        );
      }
      ctx.store.audit(ctx.user, 'report_create', targetType, targetId, `举报原因：${reason}`, ctx.ip);
      ctx.store.save();
      return { ok: true, message: '举报已提交，审核团队会尽快处理。' };
    },
  );

  /* ---------------- 拉黑 ---------------- */
  get('/api/blocks', async (ctx) => {
    const blocked = ctx.store.db.blocks
      .filter((block) => block.userId === ctx.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((block) => {
        const user = ctx.store.userById(block.blockedId);
        return {
          id: block.id,
          createdAt: block.createdAt,
          user: user ? miniUser(user) : null,
        };
      })
      .filter((item) => item.user);
    return { ok: true, blocks: blocked };
  });

  post('/api/blocks/:userId', async (ctx) => {
    const target = ctx.store.userById(ctx.params.userId);
    if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
    if (target.id === ctx.user.id) throw new ApiError(400, '不能拉黑自己。', 'self');
    const existing = ctx.store.db.blocks.find(
      (block) => block.userId === ctx.user.id && block.blockedId === target.id,
    );
    if (existing) {
      ctx.store.db.blocks = ctx.store.db.blocks.filter((block) => block.id !== existing.id);
      ctx.store.save();
      return { ok: true, blocked: false, message: '已解除拉黑。' };
    }
    ctx.store.db.blocks.push({
      id: ctx.store.nextId('b'),
      userId: ctx.user.id,
      blockedId: target.id,
      createdAt: nowIso(),
    });
    ctx.store.audit(ctx.user, 'block_user', 'user', target.id, `拉黑 ${target.nickname}`, ctx.ip);
    ctx.store.save();
    return { ok: true, blocked: true, message: '已拉黑。对方将无法给你发私信或评论你的作品。' };
  });

  /* ---------------- 私信 ---------------- */
  get('/api/messages/threads', async (ctx) => {
    requireMessageAccess(ctx.store, ctx.user);
    const mine = ctx.store.db.messages.filter(
      (message) =>
        (message.fromId === ctx.user.id || message.toId === ctx.user.id) &&
        !(message.deletedFor || []).includes(ctx.user.id),
    );
    const groups = new Map();
    for (const message of mine) {
      const otherId = message.fromId === ctx.user.id ? message.toId : message.fromId;
      const current = groups.get(otherId);
      if (!current || message.createdAt > current.lastAt) {
        groups.set(otherId, { otherId, lastAt: message.createdAt, lastMessage: message });
      }
    }
    const threads = [...groups.values()]
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
      .map((group) => {
        const other = ctx.store.userById(group.otherId);
        const unread = mine.filter(
          (message) => message.fromId === group.otherId && message.toId === ctx.user.id && !message.readAt,
        ).length;
        const last = group.lastMessage;
        return {
          user: miniUser(other),
          lastMessage: last.recalledAt
            ? '消息已撤回'
            : last.content || (last.video ? '[视频]' : last.image ? '[图片]' : ''),
          lastAt: group.lastAt,
          unread,
        };
      });
    return { ok: true, threads };
  });

  get('/api/messages/:userId', async (ctx) => {
    const other = ctx.store.userById(ctx.params.userId);
    if (!other) throw new ApiError(404, '用户不存在。', 'not_found');
    requireMessageAccess(ctx.store, ctx.user, other.id);
    const messages = ctx.store.db.messages
      .filter(
        (message) =>
          ((message.fromId === ctx.user.id && message.toId === other.id) ||
            (message.fromId === other.id && message.toId === ctx.user.id)) &&
          !(message.deletedFor || []).includes(ctx.user.id),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-300);
    let changed = false;
    for (const message of messages) {
      if (message.fromId === other.id && message.toId === ctx.user.id && !message.readAt) {
        message.readAt = nowIso();
        changed = true;
      }
    }
    if (changed) ctx.store.save();
    const blocked = blockedBetween(ctx.store, ctx.user.id, other.id);
    const drawingAccess = drawingLinkedIds(ctx.store, ctx.user.id).has(other.id);
    const adminChatUnlocked = other.role === 'admin' && Boolean(ctx.user.adminChatUnlocked);
    const adminViewer = ctx.user.role === 'admin';
    return {
      ok: true,
      other: publicUser(other, ctx.user),
      messages: messages.map((message) => ({
        id: message.id,
        fromId: message.fromId,
        toId: message.toId,
        content: message.recalledAt ? '' : message.content,
        image: message.recalledAt ? '' : message.image || '',
        video: message.recalledAt ? '' : message.video || '',
        createdAt: message.createdAt,
        readAt: message.recalledAt ? null : message.readAt,
        recalled: Boolean(message.recalledAt),
        mine: message.fromId === ctx.user.id,
      })),
      blocked,
      canSend:
        !blocked &&
        (adminChatUnlocked || other.allowMessages !== false) &&
        (drawingAccess || adminChatUnlocked || !(other.role === 'admin' && !['lord', 'chancellor', 'admin'].includes(ctx.user.role))),
      ...(adminViewer ? { adminChatUnlocked: Boolean(other.adminChatUnlocked) } : {}),
    };
  });

  post(
    '/api/messages',
    async (ctx) => {
      const toUserId = String(ctx.body.toUserId || '');
      const other = ctx.store.userById(toUserId);
      if (!other) throw new ApiError(404, '用户不存在。', 'not_found');
      requireMessageAccess(ctx.store, ctx.user, other.id);
      if (other.id === ctx.user.id) throw new ApiError(400, '不能给自己发私信。', 'self');
      const drawingAccess = drawingLinkedIds(ctx.store, ctx.user.id).has(other.id);
      const adminChatUnlocked = other.role === 'admin' && Boolean(ctx.user.adminChatUnlocked);
      if (other.role === 'admin' && !['lord', 'chancellor', 'admin'].includes(ctx.user.role) && !drawingAccess && !adminChatUnlocked) {
        throw new ApiError(403, '普通岛民不能直接私信屿主，请到朝拜页递话。', 'worship_only');
      }
      if (other.status !== 'active') throw new ApiError(400, '对方账号当前不可用。', 'user');
      if (other.allowMessages === false && !adminChatUnlocked) {
        throw new ApiError(403, '对方关闭了私信，暂时无法发送。', 'messages_off');
      }
      if (blockedBetween(ctx.store, ctx.user.id, other.id)) {
        throw new ApiError(403, '你们之间存在拉黑关系，无法发送私信。', 'blocked');
      }
      const privilegedToOwner =
        other.role === 'admin' && ['lord', 'chancellor'].includes(ctx.user.role);
      if (!privilegedToOwner && !adminChatUnlocked) {
        const bucket = rateLimit.check(`message:${ctx.user.id}`, 40, 60 * 60 * 1000);
        if (!bucket.allowed) throw new ApiError(429, '私信发送太频繁了。', 'rate_limit');
      }
      const hasImage = Boolean(ctx.body.image);
      const hasVideo = Boolean(ctx.body.video);
      if (hasImage && hasVideo) throw new ApiError(400, '一条消息只能发送一种附件。', 'media_single');
      const hasContent = Boolean(String(ctx.body.content || '').trim());
      if (!hasContent && !hasImage && !hasVideo) {
        throw new ApiError(400, '写一句话，或选择图片 / 视频。', 'message_required');
      }
      const content = validate.text(ctx.body.content, { max: 1000, label: '私信' });
      const image = hasImage ? saveImage(ctx.body.image, 'message') : '';
      const video = hasVideo ? saveVideo(ctx.body.video, 'message-video') : '';
      const message = {
        id: ctx.store.nextId('msg'),
        fromId: ctx.user.id,
        toId: other.id,
        content,
        image,
        video,
        createdAt: nowIso(),
        readAt: null,
      };
      ctx.store.db.messages.push(message);
      if (ctx.store.db.messages.length > 10000) ctx.store.db.messages.splice(0, ctx.store.db.messages.length - 10000);
      ctx.store.save();
      return {
        ok: true,
        message: { ...message, mine: true },
      };
    },
  );

  post(
    '/api/admin/users/:id/chat-unlock',
    async (ctx) => {
      const target = ctx.store.userById(ctx.params.id);
      if (!target) throw new ApiError(404, '用户不存在。', 'not_found');
      if (target.role === 'admin') throw new ApiError(400, '不能限制屿主账号。', 'protected');
      target.adminChatUnlocked = !target.adminChatUnlocked;
      ctx.store.audit(
        ctx.user,
        'admin_chat_unlock',
        'user',
        target.id,
        `${target.adminChatUnlocked ? '解除' : '恢复'} ${target.nickname} 与屿主的聊天限制`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        unlocked: Boolean(target.adminChatUnlocked),
        message: target.adminChatUnlocked
          ? `已解除 ${target.nickname} 与屿主的聊天限制。`
          : `已恢复 ${target.nickname} 与屿主的聊天限制。`,
      };
    },
    { roles: ['admin'] },
  );

  post('/api/messages/:id/recall', async (ctx) => {
    requireMessageAccess(ctx.store, ctx.user);
    const message = ctx.store.db.messages.find((item) => item.id === ctx.params.id);
    if (!message || (message.deletedFor || []).includes(ctx.user.id)) {
      throw new ApiError(404, '这条消息不存在。', 'not_found');
    }
    if (message.fromId !== ctx.user.id) {
      throw new ApiError(403, '只能撤回自己发送的消息。', 'forbidden');
    }
    if (message.recalledAt) return { ok: true, recalled: true };
    const sentAt = Date.parse(message.createdAt);
    if (!Number.isFinite(sentAt) || Date.now() - sentAt > 5 * 60 * 1000) {
      throw new ApiError(409, '超过五分钟，这条消息只能删除。', 'recall_expired');
    }
    message.recalledAt = nowIso();
    message.content = '';
    if (message.image) deleteImage(message.image);
    if (message.video) deleteImage(message.video);
    message.image = '';
    message.video = '';
    ctx.store.save();
    return { ok: true, recalled: true };
  });

  del('/api/messages/thread/:userId', async (ctx) => {
    requireMessageAccess(ctx.store, ctx.user);
    const otherId = String(ctx.params.userId || '');
    const messages = ctx.store.db.messages.filter(
      (message) =>
        (message.fromId === ctx.user.id && message.toId === otherId) ||
        (message.fromId === otherId && message.toId === ctx.user.id),
    );
    for (const message of messages) {
      const deletedFor = Array.isArray(message.deletedFor) ? message.deletedFor : [];
      if (!deletedFor.includes(ctx.user.id)) deletedFor.push(ctx.user.id);
      message.deletedFor = deletedFor;
    }
    // 双方都删除后，不再保留这条消息。
    const removed = ctx.store.db.messages.filter((message) => {
      if (!messages.includes(message)) return true;
      const deletedFor = message.deletedFor || [];
      return !(message.fromId === ctx.user.id
        ? deletedFor.includes(message.toId)
        : deletedFor.includes(message.fromId));
    });
    for (const message of ctx.store.db.messages) {
      if (!messages.includes(message) || removed.includes(message)) continue;
      if (message.image) deleteImage(message.image);
      if (message.video) deleteImage(message.video);
    }
    ctx.store.db.messages = removed;
    ctx.store.save();
    return { ok: true };
  });

  del('/api/messages/:id', async (ctx) => {
    requireMessageAccess(ctx.store, ctx.user);
    const index = ctx.store.db.messages.findIndex((item) => item.id === ctx.params.id);
    if (index < 0) throw new ApiError(404, '这条消息不存在。', 'not_found');
    const message = ctx.store.db.messages[index];
    if (message.fromId !== ctx.user.id && message.toId !== ctx.user.id) {
      throw new ApiError(403, '只能删除自己的私信。', 'forbidden');
    }
    const deletedFor = Array.isArray(message.deletedFor) ? message.deletedFor : [];
    if (!deletedFor.includes(ctx.user.id)) deletedFor.push(ctx.user.id);
    message.deletedFor = deletedFor;
    const otherId = message.fromId === ctx.user.id ? message.toId : message.fromId;
    if (deletedFor.includes(otherId)) {
      if (message.image) deleteImage(message.image);
      if (message.video) deleteImage(message.video);
      ctx.store.db.messages.splice(index, 1);
    }
    ctx.store.save();
    return { ok: true };
  });

  /* ---------------- 头像与隐私偏好 ---------------- */
  post('/api/auth/avatar', async (ctx) => {
    if (!ctx.body.image) throw new ApiError(400, '请选择头像图片。', 'image_required');
    const old = ctx.user.avatar;
    const avatar = saveImage(ctx.body.image, 'avatar');
    ctx.user.avatar = avatar;
    if (old) deleteImage(old);
    ctx.store.save();
    return { ok: true, user: publicUser(ctx.user, ctx.user) };
  });

  del('/api/auth/avatar', async (ctx) => {
    if (ctx.user.avatar) deleteImage(ctx.user.avatar);
    ctx.user.avatar = '';
    ctx.store.save();
    return { ok: true, user: publicUser(ctx.user, ctx.user) };
  });

  patch('/api/auth/preferences', async (ctx) => {
    if (ctx.body.allowMessages !== undefined) ctx.user.allowMessages = Boolean(ctx.body.allowMessages);
    if (ctx.body.hideWorks !== undefined) {
      ctx.user.hideWorks = Boolean(ctx.body.hideWorks);
      ctx.store.audit(
        ctx.user,
        'privacy_hide_works',
        'user',
        ctx.user.id,
        ctx.user.hideWorks ? '隐藏自己的作品' : '公开自己的作品',
        ctx.ip,
      );
    }
    ctx.store.save();
    return { ok: true, user: publicUser(ctx.user, ctx.user) };
  });
}

module.exports = { registerSocialRoutes, REPORT_REASONS, blockedBetween };
