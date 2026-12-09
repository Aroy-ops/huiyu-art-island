'use strict';

const { ApiError } = require('./http');

const PHONE_RE = /^1[3-9]\d{9}$/;
const CATEGORIES = new Set(['fanart', 'oc', 'art']);

function text(value, { min = 0, max = 2000, label = '内容', required = false } = {}) {
  if (value == null) value = '';
  if (typeof value !== 'string') throw new ApiError(400, `${label}格式不正确。`, 'invalid');
  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (required && !cleaned) throw new ApiError(400, `请填写${label}。`, 'required');
  if (cleaned.length < min) throw new ApiError(400, `${label}至少需要 ${min} 个字符。`, 'too_short');
  if (cleaned.length > max) throw new ApiError(400, `${label}不能超过 ${max} 个字符。`, 'too_long');
  return cleaned;
}

function username(value) {
  const cleaned = text(value, { min: 3, max: 20, label: '用户名', required: true }).normalize('NFKC');
  if (!/^[\p{L}\p{N}_]+$/u.test(cleaned)) {
    throw new ApiError(400, '用户名只能包含文字、字母、数字和下划线。', 'username_chars');
  }
  return cleaned.toLowerCase();
}

function phone(value) {
  const cleaned = String(value || '').trim();
  if (!PHONE_RE.test(cleaned)) throw new ApiError(400, '请输入正确的 11 位手机号。', 'phone');
  return cleaned;
}

function code(value) {
  const cleaned = String(value || '').trim();
  if (!/^\d{6}$/.test(cleaned)) throw new ApiError(400, '请输入 6 位验证码。', 'code');
  return cleaned;
}

function password(value) {
  const cleaned = String(value || '');
  if (cleaned.length < 8 || cleaned.length > 72) {
    throw new ApiError(400, '密码需为 8–72 个字符。', 'password');
  }
  if (!/[A-Za-z]/.test(cleaned) || !/\d/.test(cleaned)) {
    throw new ApiError(400, '密码需同时包含字母和数字。', 'password_weak');
  }
  return cleaned;
}

function nickname(value) {
  const cleaned = text(value, { min: 2, max: 16, label: '昵称', required: true }).normalize('NFKC');
  if (!/^[\p{L}\p{N}_·\-\s]+$/u.test(cleaned)) {
    throw new ApiError(400, '昵称只能包含文字、字母、数字、下划线、间隔号。', 'nickname');
  }
  return cleaned;
}

function category(value) {
  const cleaned = String(value || '');
  if (!CATEGORIES.has(cleaned)) throw new ApiError(400, '请选择作品分类。', 'category');
  return cleaned;
}

function tags(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new ApiError(400, '标签格式不正确。', 'tags');
  const seen = new Set();
  const result = [];
  for (const item of value) {
    const tag = text(String(item), { max: 16, label: '标签' });
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= 8) break;
  }
  return result;
}

function decision(value) {
  if (value !== 'approve' && value !== 'reject') {
    throw new ApiError(400, '审核结果不正确。', 'decision');
  }
  return value;
}

function integer(value, { min, max, fallback, label = '数值' }) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) {
    if (fallback != null) return fallback;
    throw new ApiError(400, `${label}不正确。`, 'number');
  }
  if (number < min || number > max) throw new ApiError(400, `${label}需在 ${min}–${max} 之间。`, 'range');
  return number;
}

function oneOf(value, list, label = '选项') {
  if (!list.includes(value)) throw new ApiError(400, `请选择正确的${label}。`, 'choice');
  return value;
}

module.exports = {
  PHONE_RE,
  CATEGORIES,
  text,
  username,
  phone,
  code,
  password,
  nickname,
  category,
  tags,
  decision,
  integer,
  oneOf,
};
