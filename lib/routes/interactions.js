'use strict';

const { get } = require('../router');
const { requireLevel } = require('../access');
const domain = require('../domain');

function miniUser(user) {
  if (!user) return null;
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

function postTarget(store, post) {
  if (!post || post.status !== 'approved') return null;
  return {
    kind: 'post',
    id: post.id,
    title: post.title,
    image: post.image || '',
    link: `#/work/${post.id}`,
    ownerId: post.userId,
    likeCount: domain.likeCount(store, 'post', post.id),
  };
}

function commentTarget(store, comment) {
  if (comment.postId) {
    const post = store.postById(comment.postId);
    return postTarget(store, post);
  }
  if (comment.ocId) {
    const oc = (store.db.ocs || []).find((item) => item.id === comment.ocId);
    if (!oc) return null;
    return {
      kind: 'oc',
      id: oc.id,
      title: oc.name,
      image: oc.image || '',
      link: `#/ocs/${oc.id}`,
      ownerId: oc.userId,
    };
  }
  if (comment.bestowalId) {
    const bestowal = (store.db.bestowals || []).find((item) => item.id === comment.bestowalId);
    if (!bestowal) return null;
    return {
      kind: 'bestowal',
      id: bestowal.id,
      title: bestowal.title,
      image: bestowal.cover || '',
      link: `#/bestowals/${bestowal.id}`,
      ownerId: bestowal.userId,
    };
  }
  return null;
}

function publicTarget(target) {
  const data = {
    kind: target.kind,
    id: target.id,
    title: target.title,
    image: target.image,
    link: target.link,
  };
  if (Number.isFinite(target.likeCount)) data.likeCount = target.likeCount;
  return data;
}

function groupedActors(store, viewerId, likes) {
  const actors = [];
  for (const like of likes) {
    if (like.userId === viewerId) continue;
    const actor = miniUser(store.userById(like.userId));
    if (!actor) continue;
    const existing = actors.find((item) => item.actor.id === actor.id);
    if (existing) {
      if (like.createdAt > existing.at) existing.at = like.createdAt;
    } else {
      actors.push({ actor, at: like.createdAt });
    }
  }
  actors.sort((a, b) => b.at.localeCompare(a.at));
  return actors;
}

function buildInteractions(store, viewer) {
  const events = [];
  const myPosts = store.db.posts.filter((post) => post.userId === viewer.id && post.status === 'approved');

  // 作品收到的赞：同一作品的赞合并为一条，并带上作品累计获赞数。
  for (const post of myPosts) {
    const likes = store.db.likes.filter(
      (like) => like.targetType === 'post' && like.targetId === post.id,
    );
    const actors = groupedActors(store, viewer.id, likes);
    if (!actors.length) continue;
    const target = postTarget(store, post);
    if (!target) continue;
    events.push({
      id: `post-likes-${post.id}`,
      kind: 'post_likes',
      actors: actors.slice(0, 3).map((item) => item.actor),
      actorCount: actors.length,
      createdAt: actors[0].at,
      target: publicTarget(target),
      link: target.link,
    });
  }

  const commentById = new Map((store.db.comments || []).map((comment) => [comment.id, comment]));

  // 自己收到的评论、回复和评论点赞，覆盖作品、人物、馈赠等所有评论区。
  for (const comment of store.db.comments || []) {
    if (comment.status !== 'visible' || comment.userId === viewer.id) continue;
    const target = commentTarget(store, comment);
    if (!target) continue;
    const actor = miniUser(store.userById(comment.userId));
    if (!actor) continue;

    if (target.ownerId === viewer.id) {
      events.push({
        id: `comment-${comment.id}`,
        kind: 'comment',
        actor,
        text: String(comment.content || '').slice(0, 160),
        createdAt: comment.createdAt,
        target: publicTarget(target),
        link: target.link,
      });
    }

    if (comment.replyToId) {
      const parent = commentById.get(comment.replyToId);
      if (parent && parent.userId === viewer.id) {
        events.push({
          id: `reply-${comment.id}`,
          kind: 'reply',
          actor,
          text: String(comment.content || '').slice(0, 160),
          createdAt: comment.createdAt,
          target: publicTarget(target),
          link: target.link,
        });
      }
    }
  }

  // 动态：收到的赞和评论。
  for (const moment of store.db.moments || []) {
    if (moment.userId !== viewer.id) continue;
    const likes = (store.db.momentLikes || []).filter((like) => like.momentId === moment.id);
    const actors = groupedActors(store, viewer.id, likes);
    const target = {
      kind: 'moment',
      id: moment.id,
      title: String(moment.content || '一条动态').replace(/\s+/g, ' ').slice(0, 60),
      image: moment.image || '',
      link: '#/moments',
      ownerId: moment.userId,
      likeCount: likes.length,
    };
    if (actors.length) {
      events.push({
        id: `moment-likes-${moment.id}`,
        kind: 'moment_likes',
        actors: actors.slice(0, 3).map((item) => item.actor),
        actorCount: actors.length,
        createdAt: actors[0].at,
        target: publicTarget(target),
        link: target.link,
      });
    }
    for (const comment of store.db.momentComments || []) {
      if (comment.momentId !== moment.id || comment.userId === viewer.id) continue;
      const actor = miniUser(store.userById(comment.userId));
      if (!actor) continue;
      events.push({
        id: `moment-comment-${comment.id}`,
        kind: 'moment_comment',
        actor,
        text: String(comment.content || '').slice(0, 160),
        createdAt: comment.createdAt,
        target: publicTarget(target),
        link: target.link,
      });
    }
  }

  // 教学区：别人对你习作的评语。
  for (const comment of store.db.teachingComments || []) {
    if (comment.userId === viewer.id) continue;
    const teaching = (store.db.teachings || []).find(
      (item) => item.id === comment.teachingId && item.status !== 'hidden',
    );
    if (!teaching || teaching.userId !== viewer.id) continue;
    const actor = miniUser(store.userById(comment.userId));
    if (!actor) continue;
    events.push({
      id: `teaching-comment-${comment.id}`,
      kind: 'teaching_comment',
      actor,
      text: String(comment.text || '').slice(0, 160),
      createdAt: comment.createdAt,
      target: {
        kind: 'teaching',
        id: teaching.id,
        title: teaching.title,
        image: teaching.image || '',
        link: '#/teaching',
      },
      link: '#/teaching',
    });
  }

  // 自己评论收到的赞（任意评论区）。
  for (const comment of store.db.comments || []) {
    if (comment.status !== 'visible' || comment.userId !== viewer.id) continue;
    const target = commentTarget(store, comment);
    if (!target) continue;
    const likes = store.db.likes.filter(
      (like) => like.targetType === 'comment' && like.targetId === comment.id,
    );
    const actors = groupedActors(store, viewer.id, likes);
    if (!actors.length) continue;
    events.push({
      id: `comment-likes-${comment.id}`,
      kind: 'comment_likes',
      actors: actors.slice(0, 3).map((item) => item.actor),
      actorCount: actors.length,
      text: String(comment.content || '').slice(0, 120),
      createdAt: actors[0].at,
      target: publicTarget(target),
      link: target.link,
    });
  }

  return events
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 80);
}

function registerInteractionRoutes() {
  get('/api/interactions', async (ctx) => {
    requireLevel(ctx.store, ctx.user, 'message');
    const items = buildInteractions(ctx.store, ctx.user);
    return {
      ok: true,
      items,
      total: items.length,
    };
  });
}

module.exports = { registerInteractionRoutes };
