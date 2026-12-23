'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { nowIso } = require('../time');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const { hasRole, setPosition } = require('../roles');

function miniUser(user) {
  return user
    ? {
        id: user.id,
        username: user.username || '',
        nickname: user.nickname,
        hue: user.hue || 14,
        avatar: user.avatar || '',
        role: user.role,
        positions: Array.isArray(user.positions) ? user.positions.slice() : [],
      }
    : null;
}

function activeModerators(store, excludeId = '') {
  return store.db.users.filter((user) => hasRole(user, 'moderator') && user.status === 'active' && user.id !== excludeId);
}

function serializeCase(store, reviewCase, viewer) {
  const target = store.userById(reviewCase.targetId);
  const initiator = store.userById(reviewCase.initiatorId);
  const eligible = activeModerators(store, reviewCase.targetId);
  const yes = reviewCase.votes.filter((vote) => vote.vote === 'approve').length;
  const no = reviewCase.votes.filter((vote) => vote.vote === 'reject').length;
  const myVote = viewer ? reviewCase.votes.find((vote) => vote.voterId === viewer.id) : null;
  return {
    id: reviewCase.id,
    status: reviewCase.status,
    reason: reviewCase.reason,
    createdAt: reviewCase.createdAt,
    closedAt: reviewCase.closedAt || null,
    target: miniUser(target),
    initiator: miniUser(initiator),
    yes,
    no,
    votesCast: reviewCase.votes.length,
    eligible: eligible.length,
    threshold: 80,
    myVote: myVote ? myVote.vote : null,
    canVote:
      viewer &&
      hasRole(viewer, 'moderator') &&
      viewer.status === 'active' &&
      viewer.id !== reviewCase.targetId &&
      reviewCase.status === 'voting',
    votes: reviewCase.votes.map((vote) => ({
      voterId: vote.voterId,
      voterName: vote.voterName,
      vote: vote.vote,
      at: vote.at,
    })),
  };
}

function registerReviewerReviewRoutes() {
  get(
    '/api/reviewer-reviews',
    async (ctx) => {
      const reviewCases = ctx.store.db.reviewerReviews
        .filter((item) => item.status === 'voting')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((item) => serializeCase(ctx.store, item, ctx.user));
      const closed = ctx.store.db.reviewerReviews
        .filter((item) => item.status !== 'voting')
        .sort((a, b) => (b.closedAt || b.createdAt).localeCompare(a.closedAt || a.createdAt))
        .slice(0, 8)
        .map((item) => serializeCase(ctx.store, item, ctx.user));
      const moderators = activeModerators(ctx.store).map((user) => {
        const reviews = ctx.store.db.posts.reduce(
          (count, post) =>
            count + (post.reviewHistory || []).filter((entry) => entry.reviewerId === user.id).length,
          0,
        );
        return {
          ...miniUser(user),
          moderatorAt: user.moderatorAt || null,
          reviews,
          hasOpenCase: ctx.store.db.reviewerReviews.some(
            (item) => item.targetId === user.id && item.status === 'voting',
          ),
        };
      });
      return { ok: true, cases: reviewCases, closed, moderators };
    },
    { roles: ['moderator', 'admin'] },
  );

  post(
    '/api/reviewer-reviews',
    async (ctx) => {
      const target = ctx.store.userById(String(ctx.body.targetId || ''));
      if (!target) throw new ApiError(404, '审核员不存在。', 'not_found');
      if (!hasRole(target, 'moderator')) throw new ApiError(400, '监督审核只能针对审核员。', 'role');
      if (target.id === ctx.user.id) throw new ApiError(400, '不能对自己发起监督审核。', 'self');
      const open = ctx.store.db.reviewerReviews.find(
        (item) => item.targetId === target.id && item.status === 'voting',
      );
      if (open) throw new ApiError(409, '这位审核员已有一个进行中的监督审核。', 'open');
      const reason = validate.text(ctx.body.reason, { min: 5, max: 300, label: '监督理由', required: true });
      const bucket = rateLimit.check(`reviewer-review:${ctx.user.id}`, 3, 24 * 60 * 60 * 1000);
      if (!bucket.allowed) throw new ApiError(429, '今天发起的监督审核太多了。', 'rate_limit');
      const item = {
        id: ctx.store.nextId('rr'),
        targetId: target.id,
        initiatorId: ctx.user.id,
        reason,
        status: 'voting',
        votes: [],
        createdAt: nowIso(),
        closedAt: null,
      };
      ctx.store.db.reviewerReviews.push(item);
      for (const moderator of activeModerators(ctx.store, target.id)) {
        if (moderator.id === ctx.user.id) continue;
        ctx.store.addNotification(
          moderator.id,
          'reviewer_review',
          '审核团队监督审核',
          `有审核员对 ${target.nickname} 发起监督审核，等待投票。`,
          '#/review?tab=oversight',
        );
      }
      ctx.store.addNotification(
        target.id,
        'reviewer_review',
        '有人对你发起监督审核',
        `理由：${reason}。审核团队会投票决定是否撤销审核员身份。`,
        '#/review?tab=oversight',
      );
      ctx.store.audit(ctx.user, 'reviewer_review_open', 'user', target.id, `发起对 ${target.nickname} 的监督审核`, ctx.ip);
      ctx.store.save();
      return { ok: true, case: serializeCase(ctx.store, item, ctx.user) };
    },
    { roles: ['moderator', 'admin'] },
  );

  post(
    '/api/reviewer-reviews/:id/vote',
    async (ctx) => {
      if (!hasRole(ctx.user, 'moderator')) {
        throw new ApiError(403, '只有审核员可以参与监督投票。', 'forbidden');
      }
      const item = ctx.store.db.reviewerReviews.find((review) => review.id === ctx.params.id);
      if (!item) throw new ApiError(404, '监督审核不存在。', 'not_found');
      if (item.status !== 'voting') throw new ApiError(409, '这次监督审核已经结束。', 'closed');
      if (item.targetId === ctx.user.id) throw new ApiError(400, '不能给自己投票。', 'self');
      const vote = validate.oneOf(ctx.body.vote, ['approve', 'reject'], '投票');
      const existing = item.votes.find((entry) => entry.voterId === ctx.user.id);
      if (existing) {
        existing.vote = vote;
        existing.at = nowIso();
      } else {
        item.votes.push({
          voterId: ctx.user.id,
          voterName: ctx.user.nickname,
          vote,
          at: nowIso(),
        });
      }
      const eligible = activeModerators(ctx.store, item.targetId);
      const target = ctx.store.userById(item.targetId);
      let closed = false;
      let revoked = false;
      if (target && eligible.length > 0 && item.votes.length >= eligible.length) {
        const yes = item.votes.filter((entry) => entry.vote === 'approve').length;
        const ratio = yes / item.votes.length;
        closed = true;
        if (ratio >= 0.8 && item.votes.length >= Math.min(2, eligible.length)) {
          revoked = true;
          setPosition(target, 'moderator', false);
          target.moderatorDemotedAt = nowIso();
          target.moderatorDemotedReason = `审核团队监督投票：${Math.round(ratio * 100)}% 同意撤销。`;
          item.status = 'revoked';
          ctx.store.addNotification(
            target.id,
            'moderator_revoked',
            '审核员身份已被撤销',
            target.moderatorDemotedReason,
            '#/studio',
          );
          ctx.store.audit(
            ctx.user,
            'reviewer_review_revoke',
            'user',
            target.id,
            `监督投票通过，撤销 ${target.nickname} 的审核员身份`,
            ctx.ip,
          );
        } else {
          item.status = 'retained';
          ctx.store.addNotification(
            target.id,
            'moderator_retained',
            '监督审核未通过',
            `审核团队投票未达到撤销门槛（${Math.round(ratio * 100)}% 同意）。`,
            '#/studio',
          );
        }
        item.closedAt = nowIso();
      }
      ctx.store.save();
      return {
        ok: true,
        case: serializeCase(ctx.store, item, ctx.user),
        closed,
        revoked,
        message: revoked
          ? '监督投票通过，审核员身份已撤销。'
          : closed
            ? '投票结束，未达到撤销门槛。'
            : '投票已记录。',
      };
    },
    { roles: ['moderator', 'admin'] },
  );
}

module.exports = { registerReviewerReviewRoutes };
