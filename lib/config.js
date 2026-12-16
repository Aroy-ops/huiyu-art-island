'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function defaultDataDir() {
  // Railway 挂载 Volume 后会自动注入这个变量；优先用它，避免忘记设置 HUIYU_DATA_DIR。
  const railwayVolume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
  if (railwayVolume) return railwayVolume;
  if (process.platform !== 'win32' && fs.existsSync('/data')) return '/data';
  return path.join(ROOT, 'data');
}

function intEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(value) ? value : fallback;
}

function boolEnv(name, fallback) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return !['0', 'false', 'off', 'no'].includes(String(value).toLowerCase());
}

const config = {
  root: ROOT,
  publicDir: path.join(ROOT, 'public'),
  dataDir: path.resolve(process.env.HUIYU_DATA_DIR || defaultDataDir()),
  port: intEnv('HUIYU_PORT', intEnv('PORT', 3000)),
  host: process.env.HUIYU_HOST || '0.0.0.0',
  siteName: process.env.HUIYU_SITE_NAME || '初屿',
  timezone: 'Asia/Shanghai',
  sessionDays: intEnv('HUIYU_SESSION_DAYS', 30),
  uploadMaxBytes: intEnv('HUIYU_UPLOAD_MB', 50) * 1024 * 1024,
  trustProxy: boolEnv('HUIYU_TRUST_PROXY', false),
  geoLookup: boolEnv('HUIYU_GEO_LOOKUP', true),
  ipMinDistanceKm: intEnv('HUIYU_IP_MIN_DISTANCE_KM', 300),
  ipMaxSpeedKmh: intEnv('HUIYU_IP_MAX_SPEED_KMH', 900),
  devShowCode: boolEnv('HUIYU_DEV_SHOW_CODE', true),
  cookieSecure: boolEnv('HUIYU_COOKIE_SECURE', false),
  admin: {
    username: (process.env.HUIYU_ADMIN_USERNAME || 'yuzhu').toLowerCase(),
    password: process.env.HUIYU_ADMIN_PASSWORD || 'Huiyu@2026',
    nickname: process.env.HUIYU_ADMIN_NICKNAME || '屿主',
  },
  constants: {
    checkinDays: 10,
    moderatorWorks: 30,
    codeTtlSeconds: 5 * 60,
    codeResendSeconds: 60,
    sessionTouchMinutes: 10,
  },
};

module.exports = config;
