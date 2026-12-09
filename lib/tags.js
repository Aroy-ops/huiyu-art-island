'use strict';

const { nowIso } = require('./time');

function normalizeTagName(value) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function findTag(store, name) {
  const needle = normalizeTagName(name).toLowerCase();
  if (!needle) return null;
  return store.db.tags.find((tag) => tag.name.toLowerCase() === needle) || null;
}

function ensureTag(store, name, userId) {
  const normalized = normalizeTagName(name);
  if (!normalized) return null;
  const existing = findTag(store, normalized);
  if (existing) return existing;
  const tag = {
    id: store.nextId('t'),
    name: normalized,
    description: '',
    createdBy: userId || null,
    createdAt: nowIso(),
    demo: false,
  };
  store.db.tags.push(tag);
  return tag;
}

function tagUseCount(store, name) {
  const needle = normalizeTagName(name).toLowerCase();
  return store.db.posts.filter((post) => {
    if (post.status !== 'approved') return false;
    const author = store.userById(post.userId);
    if (author && author.hideWorks) return false;
    return (post.tags || []).some((tag) => String(tag).toLowerCase() === needle);
  }).length;
}

function listTags(store) {
  return store.db.tags
    .map((tag) => ({
      ...tag,
      count: tagUseCount(store, tag.name),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

module.exports = { normalizeTagName, findTag, ensureTag, tagUseCount, listTags };
