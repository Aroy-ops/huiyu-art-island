'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { nowIso, dayKey } = require('../time');
const domain = require('../domain');
const validate = require('../validate');
const { setBan } = require('../bans');
const { hasRole, hasAnyRole, setPosition } = require('../roles');

const REPORT_REASON_LABEL = {
  ai: 'AI 融图 / AI 生图',
  repost: '搬运 / 盗用作品',
  screenshot: '截图外传',
  harassment: '骚扰 / 攻击',
  other: '其他',
};

function assertPending(item, label) {
  if (!item) throw new ApiError(404, `${label}不存在。`, 'not_found');
  if (item.status !== 'pending') throw new ApiError(409, `这条${label}已经审核过了。`, 'reviewed');
}

function serializeReport(store, report) {
  const reporter = store.userById(report.reporterId);
  let target = null;
  if (report.targetType === 'post') {
    const post = store.postById(report.targetId);
    if (post) {
      const author = store.userById(post.userId);
      target = {
        type: 'post',
        id: post.id,
        title: post.title,
        image: post.image,
        status: post.status,
        author: author ? { id: author.id, nickname: author.nickname, avatar: author.avatar || '', hue: author.hue || 14 } : null,
      };
    }
  } else if (report.targetType === 'comment') {
    const comment = store.db.comments.find((item) => item.id === report.targetId);
    if (comment) {
      const author = store.userById(comment.userId);
      const post = store.postById(comment.postId);
      target = {
        type: 'comment',
        id: comment.id,
        content: comment.content,
        status: comment.status,
        postId: comment.postId,
        postTitle: post ? post.title : '',
        author: author ? { id: author.id, nickname: author.nickname, avatar: author.avatar || '', hue: author.hue || 14 } : null,
      };
    }
  } else if (report.targetType === 'user') {
    const user = store.userById(report.targetId);
    if (user) {
      target = {
        type: 'user',
        id: user.id,
        nickname: user.nickname,
        role: user.role,
        status: user.status,
        avatar: user.avatar || '',
        hue: user.hue || 14,
      };
    }
  }
  return {
    id: report.id,
    reason: report.reason,
    reasonLabel: REPORT_REASON_LABEL[report.reason] || report.reason,
    detail: report.detail || '',
    status: report.status,
    createdAt: report.createdAt,
    reporter: reporter
      ? { id: reporter.id, nickname: reporter.nickname, avatar: reporter.avatar || '', hue: reporter.hue || 14 }
      : null,
    target,
  };
}

function requireReviewRole(user, type, store) {
  if (hasRole(user, 'admin')) return;
  const manager = hasAnyRole(user, ['lord', 'chancellor']);
  const moderator = hasRole(user, 'moderator');
  if (!manager && !moderator) {
    throw new ApiError(403, '你没有审核权限。', 'forbidden');
  }
  if (type === 'post') return;
  if (!manager) {
    throw new ApiError(403, '审核员只能审核作品。', 'forbidden');
  }
  if (type === 'moderator') throw new ApiError(403, '审核员申请只能由屿主处理。', 'forbidden');
  if (type === 'checkin' && store.settings.reviewersCanReviewCheckins === false && !['lord', 'chancellor'].includes(user.role)) {
    throw new ApiError(403, '当前打卡审核仅限屿主处理。', 'forbidden');
  }
}

function scopedReviewSummary(store, user) {
  const summary = domain.reviewSummary(store);
  if (hasAnyRole(user, ['admin', 'lord', 'chancellor'])) return summary;
  return { posts: summary.posts };
}

function registerReviewRoutes() {
  get(
    '/api/review/summary',
    async (ctx) => ({ ok: true, summary: scopedReviewSummary(ctx.store, ctx.user) }),
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );

  get(
    '/api/review/queue',
    async (ctx) => {
      const isAdmin = hasRole(ctx.user, 'admin');
      const canReviewOther = hasAnyRole(ctx.user, ['admin', 'lord', 'chancellor']);
      const data = {
        posts: domain.postReviewQueue(ctx.store),
        moderators: isAdmin ? domain.moderatorReviewQueue(ctx.store) : [],
      };
      if (canReviewOther) {
        data.checkins = domain.checkinReviewQueue(ctx.store);
        data.formal = domain.formalReviewQueue(ctx.store);
        data.reports = ctx.store.db.reports
          .filter((report) => report.status === 'pending')
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((report) => serializeReport(ctx.store, report));
        data.events = ctx.store.db.events
          .filter((event) => event.status === 'pending')
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((event) => domain.serializeEvent(ctx.store, event, ctx.user));
      }
      const type = ctx.query.get('type');
      if (type && Object.prototype.hasOwnProperty.call(data, type)) {
        return { ok: true, type, items: data[type] || [], counts: scopedReviewSummary(ctx.store, ctx.user) };
      }
      return { ok: true, ...data, counts: scopedReviewSummary(ctx.store, ctx.user) };
    },
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/review/checkins/:id',
    async (ctx) => {
      requireReviewRole(ctx.user, 'checkin', ctx.store);
      const checkin = ctx.store.checkinById(ctx.params.id);
      assertPending(checkin, '打卡');
      if (checkin.userId === ctx.user.id) throw new ApiError(400, '不能审核自己的打卡。', 'self_review');
      const decision = validate.decision(ctx.body.decision);
      const note = validate.text(ctx.body.note, { max: 500, label: '审核意见' });
      if (decision === 'reject' && !note) {
        throw new ApiError(400, '驳回时请写一句原因，方便对方修改。', 'note_required');
      }
      const applicant = ctx.store.userById(checkin.userId);
      if (!applicant) throw new ApiError(404, '打卡用户不存在。', 'not_found');
      const beforeApproved = domain.approvedCheckinCount(ctx.store, applicant);
      checkin.status = decision === 'approve' ? 'approved' : 'rejected';
      checkin.reviewedAt = nowIso();
      checkin.reviewerId = ctx.user.id;
      checkin.reviewerName = ctx.user.nickname;
      checkin.reviewNote = note;

      let formalCreated = false;
      if (decision === 'approve') {
        const afterApproved = domain.approvedCheckinCount(ctx.store, applicant);
        const unlocks = [
          [1, '现在可以查看画廊、作品和排行榜，也可以发布作品了。'],
          [2, '现在可以点赞评论、上传馈赠和私信了。'],
          [4, '现在可以进入教学、活动、标签、动态和人物了。'],
          [7, '完整社区功能已解锁：收藏、处刑、朝拜与岗位等。'],
        ];
        for (const [days, message] of unlocks) {
          if (beforeApproved < days && afterApproved >= days) {
            ctx.store.addNotification(
              applicant.id,
              'onboarding_unlock',
              `解锁新功能 · ${days} 天`,
              message,
              '#/studio',
            );
          }
        }
        formalCreated = Boolean(domain.maybeCreateFormalApplication(ctx.store, applicant));
      }
      ctx.store.addNotification(
        applicant.id,
        decision === 'approve' ? 'checkin_approved' : 'checkin_rejected',
        decision === 'approve' ? '打卡通过' : '打卡被驳回',
        decision === 'approve'
          ? `第 ${checkin.seq} 天的绘画记录通过了审核。${note ? `审核意见：${note}` : ''}`
          : `第 ${checkin.seq} 天的记录被驳回：${note}。今天可以重新提交。`,
        '#/studio',
      );
      ctx.store.audit(
        ctx.user,
        decision === 'approve' ? 'checkin_approve' : 'checkin_reject',
        'checkin',
        checkin.id,
        `用户 ${applicant.nickname} 第 ${checkin.seq} 天打卡${decision === 'approve' ? '通过' : '驳回'}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'approve' ? '打卡已通过。' : '打卡已驳回，对方可以当天重新提交。',
        formalCreated,
        counts: domain.reviewSummary(ctx.store),
      };
    },
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/review/posts/:id',
    async (ctx) => {
      requireReviewRole(ctx.user, 'post', ctx.store);
      const post = ctx.store.postById(ctx.params.id);
      assertPending(post, '作品');
      if (post.userId === ctx.user.id && ctx.user.role !== 'admin') {
        throw new ApiError(400, '不能审核自己的作品。', 'self_review');
      }
      const decision = validate.decision(ctx.body.decision);
      const note = validate.text(ctx.body.note, { max: 500, label: '审核意见' });
      if (decision === 'reject' && !note) {
        throw new ApiError(400, '驳回时请写一句原因。', 'note_required');
      }
      const author = ctx.store.userById(post.userId);
      post.status = decision === 'approve' ? 'approved' : 'rejected';
      post.reviewedAt = nowIso();
      post.reviewerId = ctx.user.id;
      post.reviewerName = ctx.user.nickname;
      post.reviewNote = note;
      post.reviewHistory = Array.isArray(post.reviewHistory) ? post.reviewHistory : [];
      post.reviewHistory.push({
        reviewerId: ctx.user.id,
        reviewerName: ctx.user.nickname,
        decision,
        note,
        at: nowIso(),
      });
      if (author) {
        ctx.store.addNotification(
          author.id,
          decision === 'approve' ? 'post_approved' : 'post_rejected',
          decision === 'approve' ? '作品已通过' : '作品被驳回',
          decision === 'approve'
            ? `《${post.title}》已公开在初屿画廊。`
            : `《${post.title}》被驳回：${note}`,
          decision === 'approve' ? `#/work/${post.id}` : '#/studio',
        );
        if (decision === 'approve' && author.role === 'member') {
          const eligibility = domain.moderatorEligibility(ctx.store, author);
          if (eligibility.eligible && eligibility.distinctDays === eligibility.required && !eligibility.pendingApplication) {
            ctx.store.addNotification(
              author.id,
              'moderator_eligible',
              '可以申请审核员了',
              `你已在 ${eligibility.distinctDays} 个不同的日子发布作品，满足审核员申请条件。`,
              '#/studio',
            );
          }
        }
      }
      ctx.store.audit(
        ctx.user,
        decision === 'approve' ? 'post_approve' : 'post_reject',
        'post',
        post.id,
        `《${post.title}》${decision === 'approve' ? '通过' : '驳回'}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'approve' ? '作品已公开。' : '作品已驳回。',
        counts: domain.reviewSummary(ctx.store),
      };
    },
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/review/formal/:id',
    async (ctx) => {
      requireReviewRole(ctx.user, 'formal', ctx.store);
      const application = ctx.store.applicationById(ctx.params.id);
      assertPending(application, '转正申请');
      if (application.type !== 'formal') throw new ApiError(400, '申请类型不正确。', 'type');
      const decision = validate.decision(ctx.body.decision);
      const note = validate.text(ctx.body.note, { max: 500, label: '审核意见' });
      if (decision === 'reject' && !note) {
        throw new ApiError(400, '驳回时请写一句原因。', 'note_required');
      }
      const applicant = ctx.store.userById(application.userId);
      if (!applicant) throw new ApiError(404, '申请人不存在。', 'not_found');
      if (decision === 'approve') {
        const applicationCheckins = (application.checkinIds || [])
          .map((id) => ctx.store.checkinById(id))
          .filter(Boolean);
        if (!domain.formalEligible(applicationCheckins)) {
          throw new ApiError(409, '这份转正申请对应的七幅打卡并未全部通过，暂时不能转正。', 'not_eligible');
        }
        applicant.role = 'member';
        applicant.formalAt = nowIso();
        application.status = 'approved';
        ctx.store.addNotification(
          applicant.id,
          'formal_approved',
          '正式登岛',
          '你的七日淬炼已经完成。从今天起，你是初屿的正式岛民，完整社区功能已解锁。',
          '#/studio',
        );
      } else {
        application.status = 'rejected';
        ctx.store.addNotification(
          applicant.id,
          'formal_rejected',
          '转正申请被驳回',
          note || '转正申请未通过，请查看审核意见。',
          '#/studio',
        );
      }
      application.reviewedAt = nowIso();
      application.reviewerId = ctx.user.id;
      application.reviewerName = ctx.user.nickname;
      application.reviewNote = note;
      ctx.store.audit(
        ctx.user,
        decision === 'approve' ? 'formal_approve' : 'formal_reject',
        'application',
        application.id,
        `${applicant.nickname} 的转正申请${decision === 'approve' ? '通过' : '驳回'}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'approve' ? `${applicant.nickname} 已正式成为岛民。` : '转正申请已驳回。',
        counts: domain.reviewSummary(ctx.store),
      };
    },
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/review/moderators/:id',
    async (ctx) => {
      if (ctx.user.role !== 'admin') throw new ApiError(403, '审核员申请只能由屿主处理。', 'forbidden');
      const application = ctx.store.applicationById(ctx.params.id);
      assertPending(application, '审核员申请');
      if (application.type !== 'moderator') throw new ApiError(400, '申请类型不正确。', 'type');
      const decision = validate.decision(ctx.body.decision);
      const note = validate.text(ctx.body.note, { max: 500, label: '审核意见' });
      if (decision === 'reject' && !note) {
        throw new ApiError(400, '驳回时请写一句原因。', 'note_required');
      }
      const applicant = ctx.store.userById(application.userId);
      if (!applicant) throw new ApiError(404, '申请人不存在。', 'not_found');
      if (decision === 'approve') {
        if (applicant.role !== 'member' && !hasRole(applicant, 'moderator')) {
          throw new ApiError(409, '对方当前身份不能成为审核员。', 'role');
        }
        const eligibility = domain.moderatorEligibility(ctx.store, applicant);
        if (!eligibility.eligible) {
          throw new ApiError(409, '对方已不满足审核员的作品条件。', 'not_eligible');
        }
        setPosition(applicant, 'moderator', true);
        applicant.moderatorAt = nowIso();
        applicant.moderatorDemotedAt = null;
        applicant.moderatorDemotedReason = '';
        application.status = 'approved';
        ctx.store.addNotification(
          applicant.id,
          'moderator_approved',
          '加入审核团队',
          '屿主通过了你的申请。你现在可以进入审核台审核作品了。',
          '#/review',
        );
      } else {
        application.status = 'rejected';
        ctx.store.addNotification(
          applicant.id,
          'moderator_rejected',
          '审核员申请被驳回',
          note || '本次审核员申请未通过。',
          '#/studio',
        );
      }
      application.reviewedAt = nowIso();
      application.reviewerId = ctx.user.id;
      application.reviewerName = ctx.user.nickname;
      application.reviewNote = note;
      ctx.store.audit(
        ctx.user,
        decision === 'approve' ? 'moderator_approve' : 'moderator_reject',
        'application',
        application.id,
        `${applicant.nickname} 的审核员申请${decision === 'approve' ? '通过' : '驳回'}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'approve' ? `${applicant.nickname} 已加入审核团队。` : '审核员申请已驳回。',
        counts: domain.reviewSummary(ctx.store),
      };
    },
    { roles: ['admin'] },
  );

  post(
    '/api/review/events/:id',
    async (ctx) => {
      requireReviewRole(ctx.user, 'event', ctx.store);
      const event = ctx.store.db.events.find((item) => item.id === ctx.params.id);
      assertPending(event, '活动申请');
      const decision = validate.decision(ctx.body.decision);
      const note = validate.text(ctx.body.note, { max: 500, label: '审核意见' });
      if (decision === 'reject' && !note) throw new ApiError(400, '驳回时请写一句原因。', 'note_required');
      const creator = ctx.store.userById(event.createdBy);
      event.status = decision === 'approve' ? 'approved' : 'rejected';
      event.reviewedAt = nowIso();
      event.reviewedBy = ctx.user.id;
      event.reviewerName = ctx.user.nickname;
      event.reviewNote = note;
      if (creator) {
        ctx.store.addNotification(
          creator.id,
          decision === 'approve' ? 'event_approved' : 'event_rejected',
          decision === 'approve' ? '活动申请通过' : '活动申请被驳回',
          decision === 'approve'
            ? `「${event.title}」已公开在活动页。`
            : `「${event.title}」未通过：${note}`,
          decision === 'approve' ? `#/events/${event.id}` : '#/studio',
        );
      }
      ctx.store.audit(
        ctx.user,
        decision === 'approve' ? 'event_approve' : 'event_reject',
        'event',
        event.id,
        `活动「${event.title}」${decision === 'approve' ? '通过' : '驳回'}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'approve' ? '活动已公开。' : '活动申请已驳回。',
        counts: domain.reviewSummary(ctx.store),
      };
    },
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );

  post(
    '/api/review/reports/:id',
    async (ctx) => {
      requireReviewRole(ctx.user, 'report', ctx.store);
      const report = ctx.store.db.reports.find((item) => item.id === ctx.params.id);
      assertPending(report, '举报');
      const decision = validate.oneOf(ctx.body.decision, ['resolve', 'dismiss'], '处理结果');
      const note = validate.text(ctx.body.note, { max: 500, label: '处理说明' });
      if (decision === 'resolve' && !note) {
        throw new ApiError(400, '处理举报时请写明处理说明。', 'note_required');
      }

      let targetLabel = '对象';
      if (decision === 'resolve') {
        if (report.targetType === 'post') {
          const post = ctx.store.postById(report.targetId);
          if (!post) throw new ApiError(404, '被举报作品不存在。', 'not_found');
          post.status = 'rejected';
          post.reviewedAt = nowIso();
          post.reviewerId = ctx.user.id;
          post.reviewerName = ctx.user.nickname;
          post.reviewNote = `举报处理：${note}`;
          post.reviewHistory = Array.isArray(post.reviewHistory) ? post.reviewHistory : [];
          post.reviewHistory.push({
            reviewerId: ctx.user.id,
            reviewerName: ctx.user.nickname,
            decision: 'removed',
            note,
            at: nowIso(),
          });
          targetLabel = `作品《${post.title}》`;
          if (post.userId !== ctx.user.id) {
            ctx.store.addNotification(
              post.userId,
              'post_removed',
              '作品因举报被移除',
              `《${post.title}》已被审核团队移除。处理说明：${note}`,
              '#/studio',
            );
          }
        } else if (report.targetType === 'comment') {
          const comment = ctx.store.db.comments.find((item) => item.id === report.targetId);
          if (!comment) throw new ApiError(404, '被举报评论不存在。', 'not_found');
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
          targetLabel = '评论';
          if (comment.userId !== ctx.user.id) {
            ctx.store.addNotification(
              comment.userId,
              'comment_removed',
              '评论因举报被移除',
              `你的评论已被审核团队移除。处理说明：${note}`,
              '#/notifications',
            );
          }
        } else if (report.targetType === 'user') {
          if (!['admin', 'lord', 'chancellor'].includes(ctx.user.role)) {
            throw new ApiError(403, '用户举报只能由屿主或封臣处理。', 'forbidden');
          }
          const target = ctx.store.userById(report.targetId);
          if (!target) throw new ApiError(404, '被举报用户不存在。', 'not_found');
          if (target.isNpc && ctx.user.role !== 'admin') {
            throw new ApiError(403, 'NPC 账号只能由屿主管理。', 'protected');
          }
          if (target.role === 'admin') throw new ApiError(403, '不能封禁屿主账号。', 'protected');
          if (ctx.user.role === 'lord' && ['lord', 'chancellor'].includes(target.role)) {
            throw new ApiError(403, '封臣不能封禁其他封臣。', 'protected');
          }
          setBan(target, { by: ctx.user, reason: `举报处理：${note}` });
          for (const [token, session] of Object.entries(ctx.store.db.sessions)) {
            if (session.userId === target.id) delete ctx.store.db.sessions[token];
          }
          targetLabel = `用户 ${target.nickname}`;
          ctx.store.addNotification(target.id, 'ban', '账号已被封禁', target.bannedReason, '');
        }
      }

      report.status = decision === 'resolve' ? 'resolved' : 'dismissed';
      report.handledBy = ctx.user.id;
      report.handlerName = ctx.user.nickname;
      report.handleNote = note;
      report.handledAt = nowIso();
      if (report.reporterId !== ctx.user.id) {
        ctx.store.addNotification(
          report.reporterId,
          'report_handled',
          '举报已处理',
          decision === 'resolve' ? `你举报的${targetLabel}已处理。${note}` : '你提交的举报经审核后未成立。',
          '#/notifications',
        );
      }
      ctx.store.audit(
        ctx.user,
        decision === 'resolve' ? 'report_resolve' : 'report_dismiss',
        'report',
        report.id,
        `${targetLabel}：${note || '未成立'}`,
        ctx.ip,
      );
      ctx.store.save();
      return {
        ok: true,
        message: decision === 'resolve' ? '举报已处理，相关内容/账号已处置。' : '举报已驳回。',
        counts: domain.reviewSummary(ctx.store),
      };
    },
    { roles: ['moderator', 'lord', 'chancellor', 'admin'] },
  );
}

module.exports = { registerReviewRoutes };
