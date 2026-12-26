'use strict';

const config = require('./config');
const { dayKey, daysBetween, nowIso, formatDate } = require('./time');
const { hasRole, hasAnyRole, setPosition } = require('./roles');

function checkinsOf(store, userId) {
  return store.db.checkins
    .filter((checkin) => checkin.userId === userId)
    .sort((a, b) => (a.dayKey === b.dayKey ? a.createdAt.localeCompare(b.createdAt) : a.dayKey.localeCompare(b.dayKey)));
}

function activeCheckinsOf(store, userId) {
  const user = store.userById(userId);
  const resetAt = user && user.ritualResetAt;
  const all = checkinsOf(store, userId);
  return resetAt ? all.filter((checkin) => checkin.createdAt >= resetAt) : all;
}

/**
 * 当前仍然“活着”的连续打卡：最后一天必须是今天或昨天，
 * 否则说明已经断签，连续天数归零。
 */
function currentRun(checkins, today = dayKey()) {
  if (!checkins.length) return [];
  const latest = checkins[checkins.length - 1];
  if (daysBetween(latest.dayKey, today) > 1) return [];
  const run = [latest];
  for (let index = checkins.length - 2; index >= 0; index -= 1) {
    const previous = checkins[index];
    if (daysBetween(previous.dayKey, run[0].dayKey) === 1) {
      run.unshift(previous);
    } else if (previous.dayKey !== run[0].dayKey) {
      break;
    }
  }
  return run;
}

function todayCheckin(checkins, today = dayKey()) {
  return checkins.find((checkin) => checkin.dayKey === today) || null;
}

/**
 * 取最近累计通过的 N 天记录；打卡可以间断，不要求日期连续。
 */
function approvedWindow(checkins, daysRequired = config.constants.checkinDays) {
  const approved = checkins.filter((checkin) => checkin.status === 'approved');
  if (approved.length < daysRequired) return null;
  return approved.slice(-daysRequired);
}

function formalEligible(checkins, daysRequired = config.constants.checkinDays) {
  return Boolean(approvedWindow(checkins, daysRequired));
}

function checkinSummary(store, user) {
  const allCheckins = checkinsOf(store, user.id);
  const checkins = activeCheckinsOf(store, user.id);
  const today = dayKey();
  const todayItem = todayCheckin(checkins, today);
  const daysRequired = config.constants.checkinDays;
  const approvedList = checkins.filter((checkin) => checkin.status === 'approved');
  const approvedCount = approvedList.length;
  const pendingToday = todayItem && todayItem.status !== 'approved' ? todayItem : null;
  const progressList = pendingToday ? [...approvedList, pendingToday] : approvedList;
  return {
    today,
    daysRequired,
    checkedToday: Boolean(todayItem),
    todayStatus: todayItem ? todayItem.status : null,
    todayCheckin: todayItem ? serializeCheckin(store, todayItem) : null,
    streak: Math.min(progressList.length, daysRequired),
    run: progressList.slice(0, daysRequired).map((item) => serializeCheckin(store, item)),
    approvedInRun: approvedCount,
    total: allCheckins.length,
    canCheckin: !todayItem || todayItem.status === 'rejected',
    eligibleFormal: approvedCount >= daysRequired,
    formalApplication: latestFormalApplication(store, user.id),
  };
}

function latestFormalApplication(store, userId) {
  const user = store.userById(userId);
  const resetAt = user && user.ritualResetAt;
  const list = store.db.applications
    .filter(
      (application) =>
        application.type === 'formal' &&
        application.userId === userId &&
        (!resetAt || application.createdAt >= resetAt),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return list[0] ? serializeApplication(store, list[0]) : null;
}

function maybeCreateFormalApplication(store, user) {
  if (user.role !== 'pending') return null;
  const checkins = activeCheckinsOf(store, user.id);
  if (!formalEligible(checkins)) return null;
  const existing = store.db.applications.find(
    (application) =>
      application.type === 'formal' &&
      application.userId === user.id &&
      (!user.ritualResetAt || application.createdAt >= user.ritualResetAt) &&
      ['pending', 'approved'].includes(application.status),
  );
  if (existing) return null;
  const run = approvedWindow(checkins, config.constants.checkinDays);
  const application = {
    id: store.nextId('a'),
    type: 'formal',
    userId: user.id,
    status: 'pending',
    checkinIds: run.map((item) => item.id),
    note: '',
    reviewerId: null,
    reviewerName: '',
    reviewNote: '',
    createdAt: nowIso(),
    reviewedAt: null,
  };
  store.db.applications.push(application);
  store.addNotification(
    user.id,
    'formal_submitted',
    '七日淬炼已完成',
    '你的七幅打卡作品已全部通过，转正申请已送入审核台。',
    '#/studio',
  );
  store.addNotification(
    'u_admin',
    'formal_pending',
    '有新的转正申请',
    `${user.nickname} 已完成七日打卡，等待转正审核。`,
    '#/review?tab=formal',
  );
  return application;
}

function reapplyFormal(store, user) {
  if (user.role !== 'pending') throw new Error('你已经不是预备岛民。');
  const checkins = activeCheckinsOf(store, user.id);
  if (!formalEligible(checkins)) throw new Error('当前累计通过的打卡尚未达到七天，暂时不能重新申请。');
  const pending = store.db.applications.find(
    (application) =>
      application.type === 'formal' &&
      application.userId === user.id &&
      (!user.ritualResetAt || application.createdAt >= user.ritualResetAt) &&
      application.status === 'pending',
  );
  if (pending) throw new Error('转正申请已在审核中。');
  const run = approvedWindow(checkins, config.constants.checkinDays);
  const application = {
    id: store.nextId('a'),
    type: 'formal',
    userId: user.id,
    status: 'pending',
    checkinIds: run.map((item) => item.id),
    note: '',
    reviewerId: null,
    reviewerName: '',
    reviewNote: '',
    createdAt: nowIso(),
    reviewedAt: null,
  };
  store.db.applications.push(application);
  store.addNotification(
    'u_admin',
    'formal_pending',
    '有新的转正申请',
    `${user.nickname} 重新提交了转正申请。`,
    '#/review?tab=formal',
  );
  return application;
}

function moderatorEligibility(store, user) {
  const approvedPosts = store.db.posts.filter((post) => post.userId === user.id && post.status === 'approved');
  const days = new Set(approvedPosts.map((post) => dayKey(new Date(post.createdAt))));
  const required = config.constants.moderatorWorks;
  const pendingApplication = store.db.applications.find(
    (application) =>
      application.type === 'moderator' && application.userId === user.id && application.status === 'pending',
  );
  return {
    required,
    approvedWorks: approvedPosts.length,
    distinctDays: days.size,
    eligible: days.size >= required,
    pendingApplication: pendingApplication
      ? serializeApplication(store, pendingApplication, { includeEligibility: false })
      : null,
    role: user.role,
    positions: Array.isArray(user.positions) ? user.positions.slice() : [],
  };
}

function sweepInactiveModerators(store) {
  const days = Math.max(1, Number(store.settings.moderatorInactiveDays) || 30);
  const threshold = days * 86400000;
  const now = Date.now();
  let changed = 0;
  for (const user of store.db.users) {
    if (!hasRole(user, 'moderator')) continue;
    const candidates = [user.lastLoginAt, user.moderatorAt, user.createdAt]
      .filter(Boolean)
      .map((value) => new Date(value).getTime())
      .filter((value) => Number.isFinite(value));
    const last = Math.max(...candidates);
    if (now - last <= threshold) continue;
    setPosition(user, 'moderator', false);
    user.moderatorDemotedAt = nowIso();
    user.moderatorDemotedReason = `超过 ${days} 天未登录，审核员资格已自动失效。`;
    store.addNotification(
      user.id,
      'moderator_demoted',
      '审核员资格已失效',
      user.moderatorDemotedReason,
      '#/studio',
    );
    store.audit(null, 'moderator_inactive_demote', 'user', user.id, user.moderatorDemotedReason, 'system');
    changed += 1;
  }
  if (changed) store.save();
  return changed;
}

function serializeCheckin(store, checkin) {
  const user = store.userById(checkin.userId);
  return {
    id: checkin.id,
    dayKey: checkin.dayKey,
    image: checkin.image,
    thumb: checkin.thumb || checkin.image || '',
    processImage: checkin.processImage || '',
    processThumb: checkin.processThumb || checkin.processImage || '',
    processVideo: checkin.processVideo || '',
    medium: checkin.medium || '',
    note: checkin.note || '',
    status: checkin.status,
    createdAt: checkin.createdAt,
    submittedAt: checkin.submittedAt || checkin.createdAt,
    reviewedAt: checkin.reviewedAt || null,
    reviewerName: checkin.reviewerName || '',
    reviewNote: checkin.reviewNote || '',
    user: user
      ? {
          id: user.id,
          username: user.username || '',
          nickname: user.nickname,
          hue: user.hue || 14,
          createdAt: user.createdAt,
        }
      : null,
    seq: checkin.seq || 0,
  };
}

function serializeApplication(store, application, { includeEligibility = true } = {}) {
  const user = store.userById(application.userId);
  const checkins = (application.checkinIds || [])
    .map((id) => store.checkinById(id))
    .filter(Boolean)
    .map((checkin) => serializeCheckin(store, checkin));
  let eligibility = null;
  let works = [];
  if (includeEligibility && application.type === 'moderator' && user) {
    eligibility = moderatorEligibility(store, user);
    works = store.db.posts
      .filter((post) => post.userId === user.id && post.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 4)
      .map((post) => post.image);
  }
  if (includeEligibility && application.type === 'formal' && user) {
    const current = formalEligible(
      (application.checkinIds || []).map((id) => store.checkinById(id)).filter(Boolean),
    );
    eligibility = { currentCheckinsEligible: current };
  }
  return {
    id: application.id,
    type: application.type,
    status: application.status,
    note: application.note || '',
    createdAt: application.createdAt,
    reviewedAt: application.reviewedAt || null,
    reviewerName: application.reviewerName || '',
    reviewNote: application.reviewNote || '',
    user: user
      ? {
          id: user.id,
          username: user.username || '',
          nickname: user.nickname,
          hue: user.hue || 14,
          createdAt: user.createdAt,
          role: user.role,
          positions: Array.isArray(user.positions) ? user.positions.slice() : [],
        }
      : null,
    checkins,
    eligibility,
    works,
  };
}

const ONBOARDING = {
  view: 1,
  message: 2,
  like: 2,
  publish: 1,
  comment: 2,
  community: 4,
  wish: 0,
  full: 7,
};

function approvedCheckinCount(store, user) {
  if (!user) return 0;
  return activeCheckinsOf(store, user.id).filter(
    (checkin) => checkin.status === 'approved',
  ).length;
}

function onboarding(store, user) {
  if (!user) {
    return {
      approved: 0,
      canView: true,
      canMessage: true,
      canLike: true,
      canPublish: true,
      canComment: true,
      canCommunity: true,
      canWish: true,
      canFull: true,
      pardoned: false,
      viewRemaining: 0,
      messageRemaining: 0,
      likeRemaining: 0,
      publishRemaining: 0,
      commentRemaining: 0,
      communityRemaining: 0,
      wishRemaining: 0,
      fullRemaining: 0,
      thresholds: ONBOARDING,
    };
  }
  if (user.role === 'admin' || user.isNpc || user.pardoned) {
    return {
      approved: approvedCheckinCount(store, user),
      canView: true,
      canMessage: true,
      canLike: true,
      canPublish: true,
      canComment: true,
      canCommunity: true,
      canWish: true,
      canFull: true,
      pardoned: Boolean(user.pardoned),
      viewRemaining: 0,
      messageRemaining: 0,
      likeRemaining: 0,
      publishRemaining: 0,
      commentRemaining: 0,
      communityRemaining: 0,
      wishRemaining: 0,
      fullRemaining: 0,
      thresholds: ONBOARDING,
    };
  }
  const approved = approvedCheckinCount(store, user);
  return {
    approved,
    canView: approved >= ONBOARDING.view,
    canMessage: approved >= ONBOARDING.message,
    canLike: approved >= ONBOARDING.like,
    canPublish: approved >= ONBOARDING.publish,
    canComment: approved >= ONBOARDING.comment,
    canCommunity: approved >= ONBOARDING.community,
    canWish: approved >= ONBOARDING.wish,
    canFull: approved >= ONBOARDING.full,
    pardoned: false,
    viewRemaining: Math.max(0, ONBOARDING.view - approved),
    messageRemaining: Math.max(0, ONBOARDING.message - approved),
    likeRemaining: Math.max(0, ONBOARDING.like - approved),
    publishRemaining: Math.max(0, ONBOARDING.publish - approved),
    commentRemaining: Math.max(0, ONBOARDING.comment - approved),
    communityRemaining: Math.max(0, ONBOARDING.community - approved),
    wishRemaining: Math.max(0, ONBOARDING.wish - approved),
    fullRemaining: Math.max(0, ONBOARDING.full - approved),
    thresholds: ONBOARDING,
  };
}

function likeCount(store, targetType, targetId) {
  return store.db.likes.filter(
    (like) => like.targetType === targetType && like.targetId === targetId,
  ).length;
}

function isLiked(store, userId, targetType, targetId) {
  if (!userId) return false;
  return store.db.likes.some(
    (like) =>
      like.userId === userId &&
      like.targetType === targetType &&
      like.targetId === targetId,
  );
}

function favoriteCount(store, postId) {
  return store.db.favorites.filter((favorite) => favorite.postId === postId).length;
}

function lobbyUnreadCount(store, user) {
  if (!user) return 0;
  const since = user.lobbyReadAt || user.createdAt || '';
  return (store.db.lobbyMessages || []).filter(
    (message) => message.userId !== user.id && (!since || message.createdAt > since),
  ).length;
}

function visibleCommentCount(store, postId) {
  return store.db.comments.filter((comment) => comment.postId === postId && comment.status === 'visible').length;
}

function visibleBestowalCommentCount(store, bestowalId) {
  return store.db.comments.filter((comment) => comment.bestowalId === bestowalId && comment.status === 'visible').length;
}

function visibleOcCommentCount(store, ocId) {
  return store.db.comments.filter((comment) => comment.ocId === ocId && comment.status === 'visible').length;
}

function canViewPost(store, viewer, post) {
  if (!post) return false;
  const visibility = post.visibility || 'public';
  if (!viewer) return visibility === 'public';
  if (viewer.id === post.userId || viewer.role === 'admin') return true;
  if (post.status === 'pending' && hasRole(viewer, 'moderator')) return true;
  if (visibility === 'public') return true;
  if (visibility === 'private') return false;
  const ids = visibility === 'whitelist' ? post.allowedUserIds || [] : post.hiddenUserIds || [];
  if (visibility === 'whitelist') return ids.includes(viewer.id);
  if (visibility === 'blacklist') return !ids.includes(viewer.id);
  return true;
}

function serializePost(store, post, viewer = null) {
  const user = store.userById(post.userId);
  const own = viewer && viewer.id === post.userId;
  const isAdmin = viewer && viewer.role === 'admin';
  const canSeeNote = own || isAdmin || hasAnyRole(viewer, ['moderator', 'lord', 'chancellor']);
  const favorited = viewer
    ? store.db.favorites.some((favorite) => favorite.postId === post.id && favorite.userId === viewer.id)
    : false;
  return {
    id: post.id,
    title: post.title,
    category: post.category,
    description: post.description || '',
    tags: post.tags || [],
    image: post.image,
    images: (Array.isArray(post.images) && post.images.length ? post.images : [post.image]).filter(Boolean),
    mediaType: post.mediaType || 'image',
    video: post.video || '',
    visibility: post.visibility || 'public',
    allowedUserIds: own || (viewer && viewer.role === 'admin') ? post.allowedUserIds || [] : undefined,
    hiddenUserIds: own || (viewer && viewer.role === 'admin') ? post.hiddenUserIds || [] : undefined,
    status: post.status,
    createdAt: post.createdAt,
    viewCount: Number(post.viewCount) || 0,
    reviewedAt: post.reviewedAt || null,
    reviewerName: post.reviewerName || '',
    reviewNote: canSeeNote ? post.reviewNote || '' : '',
    favoriteCount: favoriteCount(store, post.id),
    commentCount: visibleCommentCount(store, post.id),
    likeCount: likeCount(store, 'post', post.id),
    liked: isLiked(store, viewer ? viewer.id : '', 'post', post.id),
    favorited,
    reviewHistory: (post.reviewHistory || []).map((entry) => ({
      reviewerName: entry.reviewerName || '',
      decision: entry.decision || '',
      at: entry.at || entry.createdAt || '',
      note: canSeeNote ? entry.note || '' : '',
    })),
    author: user
      ? {
          id: user.id,
          username: own || isAdmin ? user.username || '' : '',
          nickname: user.nickname,
          hue: user.hue || 14,
          avatar: user.avatar || '',
          bio: user.bio || '',
          role: user.role,
          positions: Array.isArray(user.positions) ? user.positions.slice() : [],
        }
      : { id: '', username: '', nickname: '已注销', hue: 14, avatar: '', bio: '', role: 'member' },
  };
}

function serializeComment(store, comment, viewer = null) {
  const user = store.userById(comment.userId);
  const post = store.postById(comment.postId);
  const bestowal = comment.bestowalId
    ? (store.db.bestowals || []).find((item) => item.id === comment.bestowalId)
    : null;
  const oc = comment.ocId
    ? (store.db.ocs || []).find((item) => item.id === comment.ocId)
    : null;
  const canDelete =
    viewer &&
    (viewer.id === comment.userId ||
      hasAnyRole(viewer, ['admin', 'moderator', 'lord', 'chancellor']) ||
      (post && post.userId === viewer.id) ||
      (bestowal && bestowal.userId === viewer.id) ||
      (oc && oc.userId === viewer.id));
  const replyTargetId = comment.replyToId || comment.parentId;
  const replyTarget = replyTargetId
    ? (store.db.comments || []).find((item) => item.id === replyTargetId)
    : null;
  const replyUser = replyTarget ? store.userById(replyTarget.userId) : null;
  return {
    id: comment.id,
    postId: comment.postId || null,
    bestowalId: comment.bestowalId || null,
    ocId: comment.ocId || null,
    parentId: comment.parentId || null,
    replyTo: replyUser
      ? { id: replyUser.id, nickname: replyUser.nickname }
      : null,
    content: comment.content,
    status: comment.status,
    createdAt: comment.createdAt,
    likeCount: likeCount(store, 'comment', comment.id),
    liked: isLiked(store, viewer ? viewer.id : '', 'comment', comment.id),
    canDelete: Boolean(canDelete),
    user: user
      ? {
          id: user.id,
          username: viewer && (viewer.id === user.id || viewer.role === 'admin') ? user.username || '' : '',
          nickname: user.nickname,
          hue: user.hue || 14,
          avatar: user.avatar || '',
          role: user.role,
          positions: Array.isArray(user.positions) ? user.positions.slice() : [],
        }
      : { id: '', username: '', nickname: '已注销', hue: 14, avatar: '', role: 'member' },
  };
}

function serializeEvent(store, event, viewer = null) {
  const creator = store.userById(event.createdBy);
  return {
    id: event.id,
    title: event.title,
    description: event.description || '',
    cover: event.cover || '',
    startDate: event.startDate,
    endDate: event.endDate,
    status: event.status,
    createdAt: event.createdAt,
    reviewedAt: event.reviewedAt || null,
    reviewerName: event.reviewerName || '',
    reviewNote:
      viewer && (viewer.id === event.createdBy || hasAnyRole(viewer, ['admin', 'moderator', 'lord', 'chancellor']))
        ? event.reviewNote || ''
        : '',
    creator: creator
      ? { id: creator.id, username: creator.username || '', nickname: creator.nickname, hue: creator.hue || 14, avatar: creator.avatar || '' }
      : { id: '', username: '', nickname: '已注销', hue: 14, avatar: '' },
  };
}

function postReviewQueue(store) {
  return store.db.posts
    .filter((post) => post.status === 'pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((post) => serializePost(store, post));
}

function checkinReviewQueue(store) {
  return store.db.checkins
    .filter((checkin) => checkin.status === 'pending')
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .map((checkin) => serializeCheckin(store, checkin));
}

function formalReviewQueue(store) {
  return store.db.applications
    .filter((application) => application.type === 'formal' && application.status === 'pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((application) => serializeApplication(store, application));
}

function moderatorReviewQueue(store) {
  return store.db.applications
    .filter((application) => application.type === 'moderator' && application.status === 'pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((application) => serializeApplication(store, application));
}

function reviewSummary(store) {
  return {
    checkins: store.db.checkins.filter((item) => item.status === 'pending').length,
    posts: store.db.posts.filter((item) => item.status === 'pending').length,
    formal: store.db.applications.filter((item) => item.type === 'formal' && item.status === 'pending').length,
    moderators: store.db.applications.filter((item) => item.type === 'moderator' && item.status === 'pending').length,
    reports: store.db.reports.filter((item) => item.status === 'pending').length,
    events: store.db.events.filter((item) => item.status === 'pending').length,
    bestowals: store.db.bestowals.filter((item) => item.status === 'pending').length,
    jobs: store.db.jobApplications.filter((item) => item.status === 'pending').length,
  };
}

function publicStats(store) {
  const approved = store.db.posts.filter((post) => {
    if (post.status !== 'approved') return false;
    const author = store.userById(post.userId);
    return !author || !author.hideWorks;
  });
  const creators = new Set(approved.map((post) => post.userId));
  const today = dayKey();
  const checkinsToday = store.db.checkins.filter((checkin) => checkin.dayKey === today).length;
  const moderators = store.db.users.filter((user) => hasAnyRole(user, ['moderator', 'lord', 'chancellor', 'admin'])).length;
  const categories = { fanart: 0, oc: 0, art: 0 };
  for (const post of approved) {
    if (categories[post.category] != null) categories[post.category] += 1;
  }
  return {
    works: approved.length,
    creators: creators.size,
    checkinsToday,
    members: store.db.users.filter((user) => hasAnyRole(user, ['member', 'moderator', 'lord', 'chancellor', 'admin'])).length,
    moderators,
    categories,
    tags: store.db.tags.length,
    events: store.db.events.filter((event) => event.status === 'approved').length,
  };
}

function categoryLabel(category) {
  return { fanart: '同人', oc: 'OC', art: '艺术' }[category] || category;
}

function notificationList(store, userId, limit = 30) {
  return store.db.notifications
    .filter((notification) => notification.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((notification) => ({
      ...notification,
      when: formatDate(notification.createdAt, true),
    }));
}

module.exports = {
  checkinsOf,
  activeCheckinsOf,
  currentRun,
  todayCheckin,
  formalEligible,
  checkinSummary,
  maybeCreateFormalApplication,
  reapplyFormal,
  moderatorEligibility,
  sweepInactiveModerators,
  serializeCheckin,
  serializeApplication,
  serializePost,
  canViewPost,
  serializeComment,
  serializeEvent,
  onboarding,
  approvedCheckinCount,
  ONBOARDING,
  likeCount,
  isLiked,
  favoriteCount,
  visibleCommentCount,
  visibleBestowalCommentCount,
  visibleOcCommentCount,
  lobbyUnreadCount,
  postReviewQueue,
  checkinReviewQueue,
  formalReviewQueue,
  moderatorReviewQueue,
  reviewSummary,
  publicStats,
  categoryLabel,
  notificationList,
};
