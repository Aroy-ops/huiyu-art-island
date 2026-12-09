'use strict';

const { timezone } = require('./config');

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 返回站点时区（默认 Asia/Shanghai）下的 YYYY-MM-DD。 */
function dayKey(date = new Date()) {
  return dayFormatter.format(date);
}

/** 在 YYYY-MM-DD 上加减天数，返回同格式字符串。 */
function addDays(key, days) {
  const [year, month, day] = key.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return utc.toISOString().slice(0, 10);
}

function isYesterday(key, today = dayKey()) {
  return addDays(today, -1) === key;
}

function daysBetween(fromKey, toKey) {
  const [y1, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function startOfDayIso(key) {
  // key 是站点时区日期；+08:00 为固定偏移（中国无夏令时）。
  return new Date(`${key}T00:00:00+08:00`).toISOString();
}

function nowIso() {
  return new Date().toISOString();
}

function minutesAgoIso(minutes, now = Date.now()) {
  return new Date(now - minutes * 60000).toISOString();
}

function formatDate(iso, withTime = false) {
  if (!iso) return '';
  const date = new Date(iso);
  const options = withTime
    ? { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
    : { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' };
  return new Intl.DateTimeFormat('zh-CN', options).format(date);
}

module.exports = {
  dayKey,
  addDays,
  isYesterday,
  daysBetween,
  startOfDayIso,
  nowIso,
  minutesAgoIso,
  formatDate,
};
