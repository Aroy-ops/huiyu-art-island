'use strict';

const { deleteImage } = require('./images');

const USER_KEYS = [
  'userId',
  'authorId',
  'fromId',
  'toId',
  'followerId',
  'followingId',
  'voterId',
  'createdBy',
  'executedBy',
  'reviewerId',
  'reportedBy',
  'blockerId',
  'blockedId',
];

function removeUserEverywhere(store, user) {
  const id = user.id;
  if (user.avatar) deleteImage(user.avatar);

  for (const post of store.db.posts.filter((item) => item.userId === id)) {
    [...new Set([...(post.images || []), post.image].filter(Boolean))].forEach((file) => deleteImage(file));
    if (post.video) deleteImage(post.video);
    if (post.processImage) deleteImage(post.processImage);
  }
  for (const checkin of store.db.checkins.filter((item) => item.userId === id)) {
    [...new Set([checkin.image, checkin.thumb, checkin.processImage, checkin.processThumb].filter(Boolean))].forEach((file) =>
      deleteImage(file),
    );
  if (checkin.processVideo) deleteImage(checkin.processVideo);
  }
  for (const wish of store.db.wishes.filter((item) => item.userId === id)) {
    if (wish.image) deleteImage(wish.image);
  }
  for (const gift of store.db.gifts.filter((item) => item.userId === id)) {
    if (gift.image) deleteImage(gift.image);
  }
  for (const teaching of store.db.teachings.filter((item) => item.userId === id)) {
    if (teaching.image) deleteImage(teaching.image);
  }
  for (const bestowal of store.db.bestowals.filter((item) => item.userId === id)) {
    if (bestowal.cover) deleteImage(bestowal.cover);
  }

  for (const [key, value] of Object.entries(store.db)) {
    if (!Array.isArray(value)) continue;
    if (key === 'users' || key === 'audit') continue;
    store.db[key] = value.filter(
      (item) => !item || !USER_KEYS.some((field) => item[field] === id),
    );
  }

  for (const [token, session] of Object.entries(store.db.sessions || {})) {
    if (session.userId === id) delete store.db.sessions[token];
  }

  store.db.users = store.db.users.filter((item) => item.id !== id);
  return true;
}

module.exports = { removeUserEverywhere };
