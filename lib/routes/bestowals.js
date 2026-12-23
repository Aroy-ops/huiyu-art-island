'use strict';

const { ApiError } = require('../http');
const { get, post, patch, del } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { saveImage, saveVideo, deleteImage } = require('../images');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { requireLevel } = require('../access');
const { hasAnyRole, canAutoApprove } = require('../roles');
const domain = require('../domain');

const TYPES = { article: '文章', link: '链接', video: '视频', brush: '笔刷', app: '安装包' };
const STAFF = ['moderator', 'lord', 'chancellor', 'admin'];

function requireBestowalAccess(store, user) {
  if (!user) throw new ApiError(401, '登录后才能进入馈赠。', 'login_required');
  if (user.role === 'admin' || user.isNpc || user.pardoned) return;
  const approved = domain.approvedCheckinCount(store, user);
  if (approved < 2) {
    throw new ApiError(
      403,
      `馈赠需要先完成 2 天审核通过的打卡，你还差 ${2 - approved} 天。`,
      'bestowal_locked',
    );
  }
}

function canUseBestowals(store, user) {
  if (!user) return false;
  if (user.role === 'admin' || user.isNpc || user.pardoned) return true;
  return domain.approvedCheckinCount(store, user) >= 2;
}

function isStaff(user) {
  return hasAnyRole(user, ['admin']) && user.status === 'active';
}

function safeUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function serialize(store, viewer, item) {
  const author = store.userById(item.userId);
  return {
    id: item.id,
    type: item.type,
    typeLabel: TYPES[item.type],
    title: item.title,
    description: item.description || '',
    body: item.body || '',
    url: item.url || '',
    video: item.video || '',
    cover: item.cover || '',
    status: item.status,
    reviewNote: item.reviewNote || '',
    createdAt: item.createdAt,
    reviewedAt: item.reviewedAt || null,
    mine: Boolean(viewer && viewer.id === item.userId),
    canEdit: Boolean(viewer && viewer.id === item.userId),
    canDelete: Boolean(viewer && (viewer.id === item.userId || hasAnyRole(viewer, ['admin', 'chancellor']))),
    author: publicUser(author, viewer),
  };
}

function registerBestowalRoutes() {
  get(
    '/api/bestowals',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      if (!viewer) throw new ApiError(401, '登录后才能进入馈赠。', 'login_required');
      const type = TYPES[ctx.query.get('type')] ? ctx.query.get('type') : '';
      const all = ctx.store.db.bestowals
        .filter((item) => (type ? item.type === type : true))
        .filter(
          (item) =>
            item.status === 'approved' ||
            item.userId === viewer.id ||
            (isStaff(viewer) && item.status === 'pending'),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        ok: true,
        bestowals: all.map((item) => serialize(ctx.store, viewer, item)),
        canReview: isStaff(viewer),
        canUpload: canUseBestowals(ctx.store, viewer),
        pendingCount: isStaff(viewer)
          ? ctx.store.db.bestowals.filter((item) => item.status === 'pending').length
          : 0,
      };
    },
    { public: true },
  );

  post('/api/bestowals', async (ctx) => {
    if (!ctx.user) throw new ApiError(401, '登录后才能上传馈赠。', 'login_required');
    requireBestowalAccess(ctx.store, ctx.user);
    const bucket = rateLimit.check(`bestowal:${ctx.user.id}`, 5, 24 * 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '今天上传的馈赠太多了。', 'rate_limit');
    const type = validate.oneOf(ctx.body.type, ['article', 'link', 'video', 'brush', 'app'], '类型');
    const title = validate.text(ctx.body.title, { min: 2, max: 100, label: '标题', required: true });
    const description = validate.text(ctx.body.description, { max: 2000, label: '介绍' });
    let body = '';
    let url = '';
    let video = '';
    if (type === 'article') {
      body = validate.text(ctx.body.body, { min: 10, max: 30000, label: '文章', required: true });
    } else if (type === 'video') {
      if (!ctx.body.video) throw new ApiError(400, '请选择要上传的视频文件。', 'video_required');
      video = saveVideo(ctx.body.video, 'bestowal-video');
    } else {
      url = safeUrl(ctx.body.url);
      if (!url) throw new ApiError(400, '请填写有效的 http/https 链接。', 'url');
    }
    const cover = ctx.body.cover ? saveImage(ctx.body.cover, 'bestowal') : '';
    const autoApproved = canAutoApprove(ctx.user);
    const item = {
      id: ctx.store.nextId('bw'),
      userId: ctx.user.id,
      type,
      title,
      description,
      body,
      url,
      video,
      cover,
      status: autoApproved ? 'approved' : 'pending',
      reviewNote: '',
      createdAt: nowIso(),
      reviewedAt: autoApproved ? nowIso() : null,
    };
    ctx.store.db.bestowals.push(item);
    if (!autoApproved) {
      for (const staff of ctx.store.db.users.filter((user) => hasAnyRole(user, ['admin']) && user.status === 'active')) {
        ctx.store.addNotification(
          staff.id,
          'bestowal_pending',
          '有新的馈赠待审',
          `${ctx.user.nickname} 上传了${TYPES[type]}《${title}》。`,
          '#/bestowals',
        );
      }
    }
    ctx.store.audit(
      ctx.user,
      'bestowal_create',
      'bestowal',
      item.id,
      autoApproved ? `上传${TYPES[type]}《${title}》并免审公开` : `上传${TYPES[type]}《${title}》`,
      ctx.ip,
    );
    ctx.store.save();
    return { ok: true, bestowal: serialize(ctx.store, ctx.user, item) };
  });

  get(
    '/api/bestowals/:id',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      if (!viewer) throw new ApiError(401, '登录后才能查看馈赠。', 'login_required');
      const item = ctx.store.db.bestowals.find((bestowal) => bestowal.id === ctx.params.id);
      if (!item) throw new ApiError(404, '这份馈赠不存在。', 'not_found');
      const visible =
        item.status === 'approved' ||
        item.userId === viewer.id ||
        (isStaff(viewer) && item.status === 'pending');
      if (!visible) throw new ApiError(404, '这份馈赠还没有公开。', 'not_found');
      return { ok: true, bestowal: serialize(ctx.store, viewer, item) };
    },
    { public: true },
  );

  patch(
    '/api/bestowals/:id',
    async (ctx) => {
      if (!ctx.user) throw new ApiError(401, '登录后才能修改馈赠。', 'login_required');
      requireBestowalAccess(ctx.store, ctx.user);
      const item = ctx.store.db.bestowals.find((bestowal) => bestowal.id === ctx.params.id);
      if (!item) throw new ApiError(404, '这份馈赠不存在。', 'not_found');
      if (item.userId !== ctx.user.id) throw new ApiError(403, '只能修改自己的馈赠。', 'forbidden');
      const autoApproved = canAutoApprove(ctx.user);
      const type = validate.oneOf(ctx.body.type, ['article', 'link', 'video', 'brush', 'app'], '类型');
      const title = validate.text(ctx.body.title, { min: 2, max: 100, label: '标题', required: true });
      const description = validate.text(ctx.body.description, { max: 2000, label: '介绍' });
      let body = '';
      let url = '';
      let nextVideo = item.video || '';
      if (type === 'article') {
        body = validate.text(ctx.body.body, { min: 10, max: 30000, label: '文章', required: true });
      } else if (type === 'video') {
        if (ctx.body.video) {
          const saved = saveVideo(ctx.body.video, 'bestowal-video');
          if (item.video) deleteImage(item.video);
          nextVideo = saved;
        } else if (!item.video) {
          url = item.url || '';
          if (!url) throw new ApiError(400, '请选择要上传的视频文件。', 'video_required');
        }
      } else {
        url = safeUrl(ctx.body.url);
        if (!url) throw new ApiError(400, '请填写有效的 http/https 链接。', 'url');
      }
      if (type !== 'video' && item.video) {
        deleteImage(item.video);
        nextVideo = '';
      }
      if (ctx.body.cover) {
        if (item.cover) deleteImage(item.cover);
        item.cover = saveImage(ctx.body.cover, 'bestowal');
      }
      item.type = type;
      item.title = title;
      item.description = description;
      item.body = body;
      item.url = url;
      item.video = type === 'video' ? nextVideo : '';
      item.status = autoApproved ? 'approved' : 'pending';
      item.reviewNote = '';
      item.reviewedAt = autoApproved ? nowIso() : null;
      if (!autoApproved) {
        for (const staff of ctx.store.db.users.filter((user) => hasAnyRole(user, ['admin']) && user.status === 'active')) {
          ctx.store.addNotification(
            staff.id,
            'bestowal_pending',
            '有馈赠被修改，等待重审',
            `${ctx.user.nickname} 修改了${TYPES[type]}《${title}》。`,
            '#/bestowals',
          );
        }
      }
      ctx.store.audit(
        ctx.user,
        'bestowal_edit',
        'bestowal',
        item.id,
        autoApproved ? `修改${TYPES[type]}《${title}》并免审公开` : `修改${TYPES[type]}《${title}》`,
        ctx.ip,
      );
      ctx.store.save();
      return { ok: true, bestowal: serialize(ctx.store, ctx.user, item) };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  del(
    '/api/bestowals/:id',
    async (ctx) => {
      if (!ctx.user) throw new ApiError(401, '登录后才能删除馈赠。', 'login_required');
      requireBestowalAccess(ctx.store, ctx.user);
      const item = ctx.store.db.bestowals.find((bestowal) => bestowal.id === ctx.params.id);
      if (!item) throw new ApiError(404, '这份馈赠不存在。', 'not_found');
      if (item.userId !== ctx.user.id && !hasAnyRole(ctx.user, ['admin', 'chancellor'])) {
        throw new ApiError(403, '只能删除自己的馈赠。', 'forbidden');
      }
      if (item.cover) deleteImage(item.cover);
      if (item.video) deleteImage(item.video);
      ctx.store.db.bestowals = ctx.store.db.bestowals.filter(
        (bestowal) => bestowal.id !== item.id,
      );
      ctx.store.audit(ctx.user, 'bestowal_delete', 'bestowal', item.id, `删除${TYPES[item.type]}《${item.title}》`, ctx.ip);
      ctx.store.save();
      return { ok: true };
    },
    { roles: ['pending', 'member', 'moderator', 'teacher', 'lord', 'chancellor', 'admin'] },
  );

  post('/api/bestowals/:id/review', async (ctx) => {
    if (!isStaff(ctx.user)) throw new ApiError(403, '只有审核团队可以审核馈赠。', 'forbidden');
    const item = ctx.store.db.bestowals.find((bestowal) => bestowal.id === ctx.params.id);
    if (!item) throw new ApiError(404, '这份馈赠不存在。', 'not_found');
    if (item.status !== 'pending') throw new ApiError(409, '这份馈赠已经审核过了。', 'reviewed');
    const decision = validate.oneOf(ctx.body.decision, ['approve', 'reject'], '审核结果');
    const note = validate.text(ctx.body.note, { max: 500, label: '审核备注' });
    item.status = decision === 'approve' ? 'approved' : 'rejected';
    item.reviewNote = note;
    item.reviewedAt = nowIso();
    ctx.store.addNotification(
      item.userId,
      decision === 'approve' ? 'bestowal_approved' : 'bestowal_rejected',
      decision === 'approve' ? '馈赠已通过' : '馈赠被驳回',
      decision === 'approve'
        ? `你上传的${TYPES[item.type]}《${item.title}》已经公开。`
        : `你上传的${TYPES[item.type]}《${item.title}》未通过：${note || '没有说明原因'}。`,
      '#/bestowals',
    );
    ctx.store.audit(ctx.user, 'bestowal_review', 'bestowal', item.id, `${TYPES[item.type]}《${item.title}》：${item.status}`, ctx.ip);
    ctx.store.save();
    return { ok: true, bestowal: serialize(ctx.store, ctx.user, item) };
  });

  get(
    '/api/bestowals/:id/comments',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      if (!viewer) throw new ApiError(401, '登录后才能查看评论。', 'login_required');
      const bestowal = ctx.store.db.bestowals.find((item) => item.id === ctx.params.id);
      if (!bestowal || bestowal.status !== 'approved') {
        throw new ApiError(404, '这份馈赠不存在。', 'not_found');
      }
      const sort = ctx.query.get('sort') === 'new' ? 'new' : 'hot';
      const all = ctx.store.db.comments
        .filter((comment) => comment.bestowalId === bestowal.id && comment.status === 'visible')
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

  post('/api/bestowals/:id/comments', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'comment');
    requireBestowalAccess(ctx.store, ctx.user);
    const bestowal = ctx.store.db.bestowals.find((item) => item.id === ctx.params.id);
    if (!bestowal || bestowal.status !== 'approved') {
      throw new ApiError(404, '这份馈赠不存在。', 'not_found');
    }
    const bucket = rateLimit.check(`comment:${ctx.user.id}`, 30, 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '评论太频繁了，休息一下。', 'rate_limit');
    const content = validate.text(ctx.body.content, { min: 1, max: 500, label: '评论', required: true });
    let parentId = null;
    let replyToId = null;
    let replyTarget = null;
    if (ctx.body.parentId) {
      const target = ctx.store.db.comments.find(
        (item) =>
          item.id === String(ctx.body.parentId) &&
          item.bestowalId === bestowal.id &&
          item.status === 'visible',
      );
      if (!target) throw new ApiError(400, '要回复的评论不存在。', 'parent');
      replyTarget = target;
      replyToId = target.id;
      parentId = target.parentId || target.id;
    }
    const comment = {
      id: ctx.store.nextId('cm'),
      postId: null,
      bestowalId: bestowal.id,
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
    if (bestowal.userId !== ctx.user.id && (!replyTarget || replyTarget.userId !== bestowal.userId)) {
      ctx.store.addNotification(
        bestowal.userId,
        'comment',
        '有新的评论',
        `${ctx.user.nickname} 评论了你的馈赠《${bestowal.title}》：${content.slice(0, 60)}`,
        `#/bestowals/${bestowal.id}`,
      );
    }
    if (replyTarget && replyTarget.userId !== ctx.user.id) {
      ctx.store.addNotification(
        replyTarget.userId,
        'reply',
        '有人回复了你的评论',
        `${ctx.user.nickname} 回复了你：${content.slice(0, 60)}`,
        `#/bestowals/${bestowal.id}`,
      );
    }
    ctx.store.audit(ctx.user, 'comment_create', 'comment', comment.id, `评论馈赠《${bestowal.title}》`, ctx.ip);
    ctx.store.save();
    return {
      ok: true,
      comment: domain.serializeComment(ctx.store, comment, ctx.user),
      count: domain.visibleBestowalCommentCount(ctx.store, bestowal.id),
    };
  });
}

module.exports = { registerBestowalRoutes };
