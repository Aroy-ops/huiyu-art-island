'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { ApiError } = require('./http');

const EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAGIC = {
  jpg: [Buffer.from([0xff, 0xd8, 0xff])],
  png: [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  gif: [Buffer.from('GIF87a'), Buffer.from('GIF89a')],
};

function magicMatches(buffer, ext) {
  if (ext === 'webp') {
    return buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  return (MAGIC[ext] || []).some((signature) => buffer.subarray(0, signature.length).equals(signature));
}

/**
 * 接收前端压缩后的 data URL，落盘并返回可访问路径。
 * 不接受 SVG（可携带脚本），只允许位图格式。
 */
function saveImage(dataUrl, prefix = 'img') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new ApiError(400, '请选择一张图片。', 'image_required');
  }
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) {
    throw new ApiError(400, '仅支持 JPG、PNG、WebP、GIF 格式的图片。', 'image_type');
  }
  const mime = match[1];
  const ext = EXT_BY_MIME[mime];
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) throw new ApiError(400, '图片内容为空。', 'image_empty');
  if (buffer.length > config.uploadMaxBytes) {
    throw new ApiError(413, `图片不能超过 ${Math.round(config.uploadMaxBytes / 1024 / 1024)}MB。`, 'image_size');
  }
  if (!magicMatches(buffer, ext)) {
    throw new ApiError(400, '图片文件内容与格式不符。', 'image_invalid');
  }
  const safePrefix = String(prefix).replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'img';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(config.dataDir, 'uploads', filename), buffer);
  return `/uploads/${filename}`;
}

function saveVideo(dataUrl, prefix = 'video') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new ApiError(400, '请选择视频文件。', 'video_required');
  }
  const match = /^data:(video\/(?:mp4|webm));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) {
    throw new ApiError(400, '仅支持 MP4 / WebM 视频。', 'video_type');
  }
  const mime = match[1];
  const ext = mime === 'video/mp4' ? 'mp4' : 'webm';
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!buffer.length) throw new ApiError(400, '视频内容为空。', 'video_empty');
  if (buffer.length > config.uploadMaxBytes) {
    throw new ApiError(413, `视频不能超过 ${Math.round(config.uploadMaxBytes / 1024 / 1024)}MB。`, 'video_size');
  }
  const valid =
    ext === 'mp4'
      ? buffer.length > 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp'
      : buffer.length > 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (!valid) throw new ApiError(400, '视频文件内容与格式不符。', 'video_invalid');
  const safePrefix = String(prefix).replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'video';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(config.dataDir, 'uploads', filename), buffer);
  return `/uploads/${filename}`;
}

function deleteImage(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return false;
  const filename = path.basename(url.slice('/uploads/'.length));
  if (!filename) return false;
  try {
    fs.unlinkSync(path.join(config.dataDir, 'uploads', filename));
    return true;
  } catch {
    return false;
  }
}

module.exports = { saveImage, saveVideo, deleteImage };
