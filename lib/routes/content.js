'use strict';

const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, saveVideo, deleteImage } = require('../images');
const { nowIso, dayKey } = require('../time');
const domain = require('../domain');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const config = require('../config');
const { ensureTag, normalizeTagName } = require('../tags');
const { requireLevel } = require('../access');
const { hasRole, hasAnyRole, canAutoApprove } = require('../roles');

const CATEGORIES = ['fanart', 'oc', 'art'];

function validateUserIds(store, value) {
  if (!Array.isArray(value)) return [];
  const active = new Set(
    store.db.users.filter((user) => user.status === 'active').map((user) => user.id),
  );
  return [...new Set(value.map(String).filter((id) => active.has(id)))].slice(0, 200);
}

function filterGallery(store, { category, q, tag, page, pageSize, sort, followingOnly = false }, viewer = null) {
  let items = store.db.posts.filter((post) => {
    if (post.status !== 'approved') return false;
    const author = store.userById(post.userId);
    if (author && author.hideWorks) return false;
    return domain.canViewPost(store, viewer, post);
  });
  if (category) items = items.filter((post) => post.category === category);
  if (followingOnly) {
    const followedIds = new Set(
      store.db.follows.filter((follow) => follow.followerId === viewer.id).map((follow) => follow.followingId),
    );
    items = items.filter((post) => followedIds.has(post.userId));
  }
  if (tag) {
    const needle = normalizeTagName(tag).toLowerCase();
    items = items.filter((post) => (post.tags || []).some((item) => String(item).toLowerCase() === needle));
  }
  if (q) {
    const needle = q.toLowerCase();
    items = items.filter((post) => {
      const author = store.userById(post.userId);
      const haystack = [
        post.title,
        post.description,
        ...(post.tags || []),
        author ? author.nickname : '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }
  if (sort === 'old') {
    items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } else if (sort === 'new') {
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    // 推荐流：新作品有冷启动曝光，点赞 / 收藏 / 评论率高会继续被推。
    const now = Date.now();
    const score = (post) => {
      const ageHours = Math.max(0, (now - Date.parse(post.createdAt)) / 3600000);
      const ageDays = Math.max(0.15, ageHours / 24);
      const likes = store.db.likes.filter(
        (like) => like.targetType === 'post' && like.targetId === post.id,
      ).length;
      const favorites = store.db.favorites.filter(
        (favorite) => favorite.postId === post.id,
      ).length;
      const comments = store.db.comments.filter(
        (comment) => comment.postId === post.id && comment.status === 'visible',
      ).length;
      const engagement = likes * 3 + favorites * 5 + comments * 5;
      const rate = engagement / ageDays;
      const freshness = Math.max(0, 7 - ageDays) / 7 * 55;
      return freshness + Math.log1p(rate) * 9 + Math.log1p(likes) * 2;
    };
    items.sort((a, b) => score(b) - score(a) || b.createdAt.localeCompare(a.createdAt));
  }
  const total = items.length;
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize).map((post) => domain.serializePost(store, post, viewer)),
    total,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

function registerContentRoutes() {
  get(
    '/api/gallery',
    async (ctx) => {
      const category = ctx.query.get('category') || '';
      if (category && !CATEGORIES.includes(category)) throw new ApiError(400, '分类不存在。', 'category');
      const q = validate.text(ctx.query.get('q') || '', { max: 60, label: '搜索词' });
      const tag = normalizeTagName(ctx.query.get('tag') || '');
      const page = validate.integer(ctx.query.get('page'), { min: 1, max: 500, fallback: 1 });
      const pageSize = validate.integer(ctx.query.get('pageSize'), { min: 1, max: 48, fallback: 24 });
      const sortParam = ctx.query.get('sort');
      const sort = sortParam === 'old' ? 'old' : sortParam === 'new' ? 'new' : 'feed';
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      const followingOnly = ctx.query.get('scope') === 'following';
      const result = filterGallery(ctx.store, { category, q, tag, page, pageSize, sort, followingOnly }, viewer);
      let users = [];
      if (q) {
        const needle = q.trim().toLowerCase();
        users = ctx.store.db.users
          .filter(
            (user) =>
              user.status === 'active' &&
              !user.isNpc &&
              (String(user.nickname || '').toLowerCase().includes(needle) ||
                String(user.username || '').toLowerCase().includes(needle)),
          )
          .sort((a, b) => {
            const aExact = a.nickname.toLowerCase() === needle ? 0 : a.nickname.toLowerCase().startsWith(needle) ? 1 : 2;
            const bExact = b.nickname.toLowerCase() === needle ? 0 : b.nickname.toLowerCase().startsWith(needle) ? 1 : 2;
            return aExact - bExact || String(a.nickname).localeCompare(String(b.nickname));
          })
          .slice(0, 24)
          .map((user) => publicUser(user, viewer));
      }
      return { ok: true, ...result, users };
    },
    { public: true },
  );

  get(
    '/api/posts/:id',
    async (ctx) => {
      const post = ctx.store.postById(ctx.params.id);
      if (!post) throw new ApiError(404, '这幅作品不存在。', 'not_found');
      const viewer = userFromRequest(ctx.store, ctx.req);
      if (!viewer || viewer.id !== post.userId) requireLevel(ctx.store, viewer, 'view');
      if (!domain.canViewPost(ctx.store, viewer, post)) throw new ApiError(404, '这幅作品不存在。', 'not_found');
      const author = ctx.store.userById(post.userId);
      if (
        author &&
        author.hideWorks &&
        viewer.id !== author.id &&
        !hasAnyRole(viewer, ['admin', 'moderator', 'lord', 'chancellor'])
      ) {
        throw new ApiError(404, '这幅作品已隐藏。', 'not_found');
      }
      if (post.status !== 'approved') {
        const canSee =
          viewer &&
          (viewer.id === post.userId ||
            hasAnyRole(viewer, ['admin', 'lord', 'chancellor']) ||
            (hasRole(viewer, 'moderator') && post.status === 'pending'));
        if (!canSee) throw new ApiError(404, '这幅作品不存在。', 'not_found');
      }
      if (post.status === 'approved' && viewer && viewer.id !== post.userId) {
        post.viewCount = (Number(post.viewCount) || 0) + 1;
        ctx.store.save();
      }
      const related = ctx.store.db.posts
        .filter(
          (item) =>
            item.status === 'approved' &&
            item.id !== post.id &&
            item.category === post.category &&
            !(ctx.store.userById(item.userId) || {}).hideWorks &&
            domain.canViewPost(ctx.store, viewer, item),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 4)
        .map((item) => domain.serializePost(ctx.store, item, viewer));
      const blockedByMe = Boolean(
        viewer && ctx.store.db.blocks.some((block) => block.userId === viewer.id && block.blockedId === post.userId),
      );
      const blockedMe = Boolean(
        viewer && ctx.store.db.blocks.some((block) => block.userId === post.userId && block.blockedId === viewer.id),
      );
      const relationship = viewer
        ? {
            self: viewer.id === post.userId,
            blockedByMe,
            blockedMe,
            canFollow:
              viewer.id !== post.userId &&
              !blockedByMe &&
              !blockedMe &&
              Boolean(author) &&
              author.status === 'active',
            isFollowing: Boolean(
              author &&
                ctx.store.db.follows.some(
                  (follow) => follow.followerId === viewer.id && follow.followingId === author.id,
                ),
            ),
          }
        : null;
      return { ok: true, post: domain.serializePost(ctx.store, post, viewer), related, relationship };
    },
    { public: true },
  );

  post('/api/posts/:id/view', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'view');
    const post = ctx.store.postById(ctx.params.id);
    if (!post || post.status !== 'approved' || !domain.canViewPost(ctx.store, ctx.user, post)) {
      throw new ApiError(404, '这幅作品不存在。', 'not_found');
    }
    if (ctx.user.id !== post.userId) {
      post.viewCount = (Number(post.viewCount) || 0) + 1;
      ctx.store.save();
    }
    return { ok: true, viewCount: Number(post.viewCount) || 0 };
  });

  post(
    '/api/posts',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'publish');
      const bucket = rateLimit.check(`post:${ctx.user.id}`, 20, 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '发布太频繁了，休息一下再画。', 'rate_limit');
      if (ctx.body.policyAgreed !== true) {
        throw new ApiError(400, '发布前需要确认原创与社区内容规则。', 'policy_required');
      }
      const mediaType = ctx.body.mediaType === 'video' ? 'video' : 'image';
      if (mediaType === 'video' && !ctx.body.video) {
        throw new ApiError(400, '请上传作品视频。', 'video_required');
      }
      const rawImages =
        mediaType === 'image'
          ? (Array.isArray(ctx.body.images) ? ctx.body.images.filter(Boolean) : ctx.body.image ? [ctx.body.image] : [])
          : [];
      if (mediaType === 'image' && !rawImages.length) {
        throw new ApiError(400, '请上传作品图片。', 'image_required');
      }
      if (rawImages.length > 9) throw new ApiError(400, '最多上传 9 张作品图片。', 'too_many_images');
      const title = validate.text(ctx.body.title, { min: 2, max: 60, label: '作品名', required: true });
      const category = ctx.body.category ? validate.category(ctx.body.category) : 'art';
      const description = validate.text(ctx.body.description, { max: 3000, label: '作品说明' });
      const tags = validate.tags(ctx.body.tags);
      for (const tag of tags) ensureTag(ctx.store, tag, ctx.user.id);
      const images = rawImages.map((dataUrl) => saveImage(dataUrl, 'work'));
      const image = mediaType === 'image' ? images[0] : ctx.body.image ? saveImage(ctx.body.image, 'work') : '/logo.svg';
      const video = mediaType === 'video' ? saveVideo(ctx.body.video, 'work') : '';
      const visibility = validate.oneOf(ctx.body.visibility || 'public', ['public', 'private', 'whitelist', 'blacklist'], '可见范围');
      const allowedUserIds = visibility === 'whitelist' ? validateUserIds(ctx.store, ctx.body.allowedUserIds) : [];
      const hiddenUserIds = visibility === 'blacklist' ? validateUserIds(ctx.store, ctx.body.hiddenUserIds) : [];
      const autoApproved = canAutoApprove(ctx.user);
      const post = {
        id: ctx.store.nextId('p'),
        userId: ctx.user.id,
        title,
        category,
        description,
        tags,
        image,
        images,
        mediaType,
        video,
        visibility,
        allowedUserIds,
        hiddenUserIds,
        status: autoApproved ? 'approved' : 'pending',
        createdAt: nowIso(),
        submittedAt: nowIso(),
        reviewedAt: autoApproved ? nowIso() : null,
        reviewerId: autoApproved ? ctx.user.id : null,
        reviewerName: autoApproved ? ctx.user.nickname : '',
        reviewNote: '',
        reviewHistory: [],
        demo: false,
      };
      ctx.store.db.posts.push(post);
      if (!autoApproved) {
        ctx.store.addNotification(
          'u_admin',
          'post_pending',
          '有新的作品待审核',
          `${ctx.user.nickname} 提交了《${title}》。`,
          '#/review?tab=posts',
        );
      }
      ctx.store.audit(
        ctx.user,
        'post_create',
        'post',
        post.id,
        autoApproved ? `发布作品《${title}》并免审公开` : `提交作品《${title}》`,
        ctx.ip,
      );
      ctx.store.save();
      return { ok: true, post: domain.serializePost(ctx.store, post, ctx.user) };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  get('/api/my/posts', async (ctx) => {
    const posts = ctx.store.db.posts
      .filter((post) => post.userId === ctx.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((post) => domain.serializePost(ctx.store, post, ctx.user));
    const counts = { approved: 0, pending: 0, rejected: 0 };
    for (const post of posts) counts[post.status] = (counts[post.status] || 0) + 1;
    return { ok: true, posts, counts };
  });

  patch(
    '/api/posts/:id',
    async (ctx) => {
      requireLevel(ctx.store, ctx.user, 'publish');
      const post = ctx.store.postById(ctx.params.id);
      if (!post) throw new ApiError(404, '作品不存在。', 'not_found');
      if (post.userId !== ctx.user.id && ctx.user.role !== 'admin') {
        throw new ApiError(403, '只能修改自己的作品。', 'forbidden');
      }
      const visibility = validate.oneOf(ctx.body.visibility, ['public', 'private', 'whitelist', 'blacklist'], '可见范围');
      post.visibility = visibility;
      post.allowedUserIds = visibility === 'whitelist' ? validateUserIds(ctx.store, ctx.body.allowedUserIds) : [];
      post.hiddenUserIds = visibility === 'blacklist' ? validateUserIds(ctx.store, ctx.body.hiddenUserIds) : [];
      ctx.store.save();
      return { ok: true, post: domain.serializePost(ctx.store, post, ctx.user) };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  del('/api/posts/:id', async (ctx) => {
    const post = ctx.store.postById(ctx.params.id);
    if (!post) throw new ApiError(404, '作品不存在。', 'not_found');
    const postAuthor = ctx.store.userById(post.userId);
    const managerCanDelete =
      ['lord', 'chancellor'].includes(ctx.user.role) &&
      postAuthor &&
      !['admin', 'lord', 'chancellor'].includes(postAuthor.role);
    if (post.userId !== ctx.user.id && ctx.user.role !== 'admin' && !managerCanDelete) {
      throw new ApiError(403, '只能删除自己的作品。', 'forbidden');
    }
    ctx.store.db.posts = ctx.store.db.posts.filter((item) => item.id !== post.id);
    [...new Set([...(post.images || []), post.image].filter(Boolean))].forEach((file) => deleteImage(file));
    if (post.video) deleteImage(post.video);
    ctx.store.audit(ctx.user, 'post_delete', 'post', post.id, `删除作品《${post.title}》`, ctx.ip);
    ctx.store.save();
    return { ok: true, message: '作品已删除。' };
  });

  get(
    '/api/users/options',
    async (ctx) => {
      if (!ctx.user) throw new ApiError(401, '请先登录。', 'login_required');
      requireLevel(ctx.store, ctx.user, 'publish');
      const q = validate.text(ctx.query.get('q') || '', { max: 40, label: '搜索词' }).toLowerCase();
      const users = ctx.store.db.users
        .filter(
          (user) =>
            user.id !== ctx.user.id &&
            user.status === 'active' &&
            !['admin', 'pending'].includes(user.role),
        )
        .map((user) => publicUser(user, ctx.user))
        .filter((user) => !q || `${user.nickname} ${user.username || ''}`.toLowerCase().includes(q))
        .sort((a, b) => a.nickname.localeCompare(b.nickname))
        .slice(0, 200);
      return { ok: true, users };
    },
    { public: true },
  );

  get(
    '/api/users/:id',
    async (ctx) => {
      const user = ctx.store.userById(ctx.params.id);
      if (!user || ['pending'].includes(user.role) && !user.demo) {
        throw new ApiError(404, '这位创作者不存在。', 'not_found');
      }
      const viewer = userFromRequest(ctx.store, ctx.req);
      if (!viewer || viewer.id !== user.id) requireLevel(ctx.store, viewer, 'view');
      const canSeeHidden =
        viewer && (viewer.id === user.id || hasAnyRole(viewer, ['admin', 'moderator', 'lord', 'chancellor']));
      const worksHidden = Boolean(user.hideWorks) && !canSeeHidden;
      const posts = ctx.store.db.posts
        .filter((post) => post.userId === user.id && post.status === 'approved')
        .filter((post) => !worksHidden && domain.canViewPost(ctx.store, viewer, post))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((post) => domain.serializePost(ctx.store, post, viewer));
      const blockedByMe =
        viewer &&
        ctx.store.db.blocks.some((block) => block.userId === viewer.id && block.blockedId === user.id);
      const blockedMe =
        viewer &&
        ctx.store.db.blocks.some((block) => block.userId === user.id && block.blockedId === viewer.id);
      const followers = ctx.store.db.follows.filter((follow) => follow.followingId === user.id);
      const following = ctx.store.db.follows.filter((follow) => follow.followerId === user.id);
      const isFollowing = Boolean(viewer && followers.some((follow) => follow.followerId === viewer.id));
      const followsMe = Boolean(viewer && following.some((follow) => follow.followingId === viewer.id));
      return {
        ok: true,
        user: publicUser(user, viewer),
        posts,
        worksHidden,
        stats: {
          works: posts.length,
          days: new Set(posts.map((post) => dayKey(new Date(post.createdAt)))).size,
          joinedAt: user.createdAt,
          followers: followers.length,
          following: following.length,
        },
        follow: {
          followers: followers.length,
          following: following.length,
          isFollowing,
          followsMe,
        },
        relationship: viewer
          ? {
              self: viewer.id === user.id,
              blockedByMe: Boolean(blockedByMe),
              blockedMe: Boolean(blockedMe),
              canMessage:
                !blockedByMe &&
                !blockedMe &&
                user.allowMessages !== false &&
                user.status === 'active' &&
                !(user.role === 'admin' && !['lord', 'chancellor', 'admin'].includes(viewer.role)),
              canFollow:
                viewer.id !== user.id && !blockedByMe && !blockedMe && user.status === 'active',
              isFollowing,
              followsMe,
            }
          : null,
      };
    },
    { public: true },
  );

  post('/api/applications/moderator', async (ctx) => {
    throw new ApiError(403, '请到「申请岗位」板块提交审核员申请，由全体岛民投票。', 'use_jobs');
  });

  post('/api/applications/formal/reapply', async (ctx) => {
    if (ctx.user.role !== 'pending') throw new ApiError(400, '你已无需申请转正。', 'role');
    try {
      const application = domain.reapplyFormal(ctx.store, ctx.user);
      ctx.store.save();
      return { ok: true, application: domain.serializeApplication(ctx.store, application) };
    } catch (error) {
      throw new ApiError(400, error.message, 'reapply');
    }
  });

  get('/api/applications/mine', async (ctx) => {
    const applications = ctx.store.db.applications
      .filter((application) => application.userId === ctx.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((application) => domain.serializeApplication(ctx.store, application));
    return { ok: true, applications };
  });

  get('/api/notifications', async (ctx) => {
    return {
      ok: true,
      notifications: domain.notificationList(ctx.store, ctx.user.id),
      unread: ctx.store.db.notifications.filter((item) => item.userId === ctx.user.id && !item.readAt).length,
    };
  });

  post('/api/notifications/read', async (ctx) => {
    const id = ctx.body.id ? String(ctx.body.id) : '';
    const now = nowIso();
    for (const notification of ctx.store.db.notifications) {
      if (notification.userId !== ctx.user.id || notification.readAt) continue;
      if (!id || notification.id === id) notification.readAt = now;
    }
    ctx.store.save();
    return { ok: true };
  });
}

module.exports = { registerContentRoutes, filterGallery };
