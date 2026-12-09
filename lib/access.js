'use strict';

const { ApiError } = require('./http');
const domain = require('./domain');

/**
 * 注册后的渐进解锁：
 * - 通过 2 天打卡后才能看作品
 * - 通过 4 天打卡后才能点赞
 * - 通过 10 天打卡后解锁评论、收藏、私信、标签、活动等完整功能
 * 正式岛民、审核员、屿主直接拥有全部权限；未登录访客仍可浏览公开画廊。
 */
function requireLevel(store, user, level) {
  if (!user) {
    throw new ApiError(401, '请先登录；完成 2 天审核通过的打卡后才能查看作品。', 'login_required');
  }
  if (['member', 'moderator', 'lord', 'admin'].includes(user.role)) return;
  const info = domain.onboarding(store, user);
  if (level === 'view' && !info.canView) {
    throw new ApiError(
      403,
      `再通过 ${info.viewRemaining} 天打卡（累计 ${info.thresholds.view} 天）后可以查看作品。`,
      'onboarding_view',
    );
  }
  if (level === 'like' && !info.canLike) {
    throw new ApiError(
      403,
      `再通过 ${info.likeRemaining} 天打卡（累计 ${info.thresholds.like} 天）后可以点赞。`,
      'onboarding_like',
    );
  }
  if (level === 'full' && !info.canFull) {
    throw new ApiError(
      403,
      `再通过 ${info.fullRemaining} 天打卡（累计 ${info.thresholds.full} 天）后解锁完整功能。`,
      'onboarding_full',
    );
  }
}

module.exports = { requireLevel };
