'use strict';

const { ApiError } = require('./http');
const domain = require('./domain');

/**
 * 七日淬炼是全部社区功能的前提：
 * - 通过 7 天审核打卡后才能看作品、点赞、关注、许愿、教学、馈赠、岗位和排行榜
 * - 只有屿主不受七日限制
 * - 未登录访客不能浏览
 */
function requireLevel(store, user, level) {
  if (!user) {
    throw new ApiError(401, '请先登录；完成七日淬炼后才能使用社区功能。', 'login_required');
  }
  if (user.role === 'admin' || user.isNpc) return;
  const info = domain.onboarding(store, user);
  if (level === 'view' && !info.canView) {
    throw new ApiError(
      403,
      `再通过 ${info.viewRemaining} 天打卡（累计 ${info.thresholds.view} 天）后可以查看作品。`,
      'onboarding_view',
    );
  }
  if (level === 'message' && !info.canMessage) {
    throw new ApiError(
      403,
      `再通过 ${info.messageRemaining} 天打卡（累计 ${info.thresholds.message} 天）后可以私信。`,
      'onboarding_message',
    );
  }
  if (level === 'like' && !info.canLike) {
    throw new ApiError(
      403,
      `再通过 ${info.likeRemaining} 天打卡（累计 ${info.thresholds.like} 天）后可以点赞。`,
      'onboarding_like',
    );
  }
  if (level === 'publish' && !info.canPublish) {
    throw new ApiError(
      403,
      `再通过 ${info.publishRemaining} 天打卡（累计 ${info.thresholds.publish} 天）后可以发布作品。`,
      'onboarding_publish',
    );
  }
  if (level === 'wish' && !info.canWish) {
    throw new ApiError(
      403,
      `再通过 ${info.wishRemaining} 天打卡（累计 ${info.thresholds.wish} 天）后可以许愿、送恩赐和参与抽选。`,
      'onboarding_wish',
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
