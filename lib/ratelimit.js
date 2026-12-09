'use strict';

const buckets = new Map();

function check(key, limit, windowMs) {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    bucket = { startedAt: now, count: 0 };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return { allowed: false, retryAfter: Math.ceil((bucket.startedAt + windowMs - now) / 1000) };
  }
  return { allowed: true, retryAfter: 0 };
}

function reset(key) {
  buckets.delete(key);
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now - bucket.startedAt > 3600000) buckets.delete(key);
  }
}, 10 * 60000).unref();

module.exports = { check, reset };
