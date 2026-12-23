'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { userFromRequest, publicUser } = require('../auth');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const domain = require('../domain');
const { requireLevel } = require('../access');
const { setPosition } = require('../roles');

const JOB_LABELS = { teacher: '教师', reviewer: '审核员' };
const VOTE_DAYS = 2;
const MIN_VOTES = 5;

function followerCount(store, userId) {
  return store.db.follows.filter((follow) => follow.followingId === userId).length;
}

function jobEligibility(store, user, type) {
  if (!user) return { eligible: false, reason: '请先登录。' };
  if (user.role === 'admin' || user.role === 'lord' || user.role === 'chancellor') {
    return { eligible: false, reason: '你已经在管理团队中。' };
  }
  if (type === 'teacher') {
    const fans = followerCount(store, user.id);
    if (fans < 100) return { eligible: false, reason: `教师需要 100 名粉丝，你现在有 ${fans} 名。`, fans };
    if (domain.approvedCheckinCount(store, user) < 7) {
      return { eligible: false, reason: '需要先完成七日淬炼。', fans };
    }
    return { eligible: true, reason: '', fans };
  }
  if (type === 'reviewer') {
    const eligibility = domain.moderatorEligibility(store, user);
    if (!eligibility.eligible) {
      return {
        eligible: false,
        reason: `审核员需要在 ${30} 个不同日期发布过作品。`,
        fans: followerCount(store, user.id),
      };
    }
    return { eligible: true, reason: '', fans: followerCount(store, user.id) };
  }
  return { eligible: false, reason: '未知岗位。' };
}

function finalizeJob(store, application) {
  if (application.status !== 'pending') return false;
  const votes = store.db.jobVotes.filter((vote) => vote.applicationId === application.id);
  const yes = votes.filter((vote) => vote.vote === 'yes').length;
  const no = votes.filter((vote) => vote.vote === 'no').length;
  const total = yes + no;
  const percent = total ? (yes / total) * 100 : 0;
  const expired = Date.now() >= new Date(application.endsAt).getTime();
  const passed = total >= MIN_VOTES && percent >= 80;
  if (!expired && !passed) return false;
  // 票数达到 80% 且达到最低票数可以提前通过；到期则按最终结果决定。
  if (!expired && passed && total >= MIN_VOTES) {
    // 继续等待更多票，但在截止前不提前落槌，避免少数票决定结果。
    return false;
  }
  application.status = passed ? 'approved' : 'rejected';
  application.closedAt = nowIso();
  application.finalYes = yes;
  application.finalNo = no;
  application.finalPercent = Math.round(percent);
  const candidate = store.userById(application.userId);
  if (candidate) {
    if (passed) {
      setPosition(candidate, application.type === 'teacher' ? 'teacher' : 'moderator', true);
      if (application.type === 'moderator') candidate.moderatorAt = nowIso();
    }
    store.addNotification(
      candidate.id,
      passed ? 'job_approved' : 'job_rejected',
      passed ? `你已成为${JOB_LABELS[application.type]}` : `岗位申请未通过`,
      passed
        ? `两天群众投票通过（${yes} 票赞成，${no} 票反对），你现在是${JOB_LABELS[application.type]}。`
        : `两天的群众投票未达到 80%（${yes} 票赞成，${no} 票反对）。`,
      passed ? (application.type === 'teacher' ? '#/teaching' : '#/review') : '#/jobs',
    );
  }
  store.audit(null, 'job_finalize', 'job', application.id, `${JOB_LABELS[application.type]}申请：${application.status}`, 'system');
  return true;
}

function jobView(store, viewer, application) {
  const candidate = store.userById(application.userId);
  const votes = store.db.jobVotes.filter((vote) => vote.applicationId === application.id);
  const yes = votes.filter((vote) => vote.vote === 'yes').length;
  const no = votes.filter((vote) => vote.vote === 'no').length;
  const total = yes + no;
  const myVote = viewer ? votes.find((vote) => vote.voterId === viewer.id) : null;
  return {
    id: application.id,
    type: application.type,
    typeLabel: JOB_LABELS[application.type],
    status: application.status,
    createdAt: application.createdAt,
    endsAt: application.endsAt,
    closedAt: application.closedAt || null,
    candidate: candidate ? publicUser(candidate, viewer) : null,
    votes: { yes, no, total, percent: total ? Math.round((yes / total) * 100) : 0 },
    myVote: myVote ? myVote.vote : null,
    canVote: Boolean(
      viewer &&
        application.status === 'pending' &&
        viewer.id !== application.userId &&
        !myVote &&
        Date.now() < new Date(application.endsAt).getTime(),
    ),
    canSeeVotes: Boolean(viewer && (application.status !== 'pending' || viewer.role === 'admin')),
  };
}

function registerJobRoutes() {
  get(
    '/api/jobs',
    async (ctx) => {
      const viewer = userFromRequest(ctx.store, ctx.req);
      requireLevel(ctx.store, viewer, 'view');
      let changed = false;
      for (const application of ctx.store.db.jobApplications) {
        if (finalizeJob(ctx.store, application)) changed = true;
      }
      if (changed) ctx.store.save();
      const applications = ctx.store.db.jobApplications
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const requirements = {
        teacher: {
          label: '教师',
          description: '100 名粉丝，完成七日淬炼；申请后 2 天内群众投票达到 80%。',
          fans: followerCount(ctx.store, viewer ? viewer.id : ''),
        },
        reviewer: {
          label: '审核员',
          description: '在 30 个不同日期发布过作品；申请后 2 天内群众投票达到 80%。',
        },
      };
      return {
        ok: true,
        applications: applications.map((application) => jobView(ctx.store, viewer, application)),
        open: applications.filter((application) => application.status === 'pending').map((application) => jobView(ctx.store, viewer, application)),
        requirements,
        canApply: {
          teacher: jobEligibility(ctx.store, viewer, 'teacher'),
          reviewer: jobEligibility(ctx.store, viewer, 'reviewer'),
        },
        minVotes: MIN_VOTES,
        voteDays: VOTE_DAYS,
      };
    },
    { public: true },
  );

  post('/api/jobs/apply', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'full');
    const type = validate.oneOf(ctx.body.type, ['teacher', 'reviewer'], '岗位');
    const eligibility = jobEligibility(ctx.store, ctx.user, type);
    if (!eligibility.eligible) throw new ApiError(403, eligibility.reason, 'not_eligible');
    const pending = ctx.store.db.jobApplications.find(
      (application) => application.userId === ctx.user.id && application.status === 'pending',
    );
    if (pending) throw new ApiError(409, '你已经有一个岗位申请在投票中。', 'pending');
    const now = Date.now();
    const application = {
      id: ctx.store.nextId('ja'),
      userId: ctx.user.id,
      type,
      status: 'pending',
      createdAt: new Date(now).toISOString(),
      endsAt: new Date(now + VOTE_DAYS * 86400000).toISOString(),
      closedAt: null,
    };
    ctx.store.db.jobApplications.push(application);
    ctx.store.addNotification(
      'u_admin',
      'job_pending',
      '有新的岗位申请',
      `${ctx.user.nickname} 申请成为${JOB_LABELS[type]}。`,
      '#/jobs',
    );
    ctx.store.audit(ctx.user, 'job_apply', 'job', application.id, `申请${JOB_LABELS[type]}`, ctx.ip);
    ctx.store.save();
    return { ok: true, application: jobView(ctx.store, ctx.user, application) };
  });

  post('/api/jobs/:id/vote', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'full');
    const application = ctx.store.db.jobApplications.find((item) => item.id === ctx.params.id);
    if (!application) throw new ApiError(404, '这个岗位申请不存在。', 'not_found');
    if (application.userId === ctx.user.id) throw new ApiError(400, '不能给自己投票。', 'self');
    if (application.status !== 'pending' || Date.now() >= new Date(application.endsAt).getTime()) {
      throw new ApiError(400, '投票已经结束。', 'closed');
    }
    const existing = ctx.store.db.jobVotes.find(
      (vote) => vote.applicationId === application.id && vote.voterId === ctx.user.id,
    );
    if (existing) throw new ApiError(409, '你已经投过票了。', 'voted');
    const vote = validate.oneOf(ctx.body.vote, ['yes', 'no'], '投票');
    const bucket = rateLimit.check(`jobvote:${ctx.user.id}`, 30, 24 * 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '今天投票太多了。', 'rate_limit');
    ctx.store.db.jobVotes.push({
      id: ctx.store.nextId('jv'),
      applicationId: application.id,
      voterId: ctx.user.id,
      vote,
      createdAt: nowIso(),
    });
    ctx.store.save();
    return { ok: true, application: jobView(ctx.store, ctx.user, application) };
  });
}

module.exports = { registerJobRoutes, jobEligibility, finalizeJob };
