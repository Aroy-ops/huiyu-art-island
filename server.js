'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const config = require('./lib/config');
const { getStore } = require('./lib/store');
const { registerRoutes } = require('./lib/routes');
const { dispatch } = require('./lib/router');
const { ApiError, sendJson, sendError, readBody, getClientIp, isSafeOrigin } = require('./lib/http');
const { userFromRequest, expireStaleSessions } = require('./lib/auth');
const { sweepInactiveModerators, publicStats } = require('./lib/domain');
const { nowIso } = require('./lib/time');
const { releaseExpiredExecutions } = require('./lib/executions');
const { settleDrawings } = require('./lib/drawings');
const { cleanupUnstartedPending } = require('./lib/pending-cleanup');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

const store = getStore();
const compressedStaticCache = new Map();
const COMPRESSIBLE_EXTENSIONS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.xml', '.webmanifest']);

function safeJoin(base, requestPath) {
  const decoded = decodeURIComponent(requestPath);
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(base, normalized);
  return full.startsWith(path.resolve(base)) ? full : null;
}

function serveFile(req, res, filePath, { immutable = false } = {}) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const hasVersionQuery = /[?&]v=[^&]+/.test(String(req.url || ''));
  const cacheImmutable = immutable || (hasVersionQuery && ext !== '.html');
  const baseHeaders = {
    ...SECURITY_HEADERS,
    'Content-Type': type,
    'Cache-Control': cacheImmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'Last-Modified': stat.mtime.toUTCString(),
    'Accept-Ranges': 'bytes',
  };
  const canCompress = COMPRESSIBLE_EXTENSIONS.has(ext) && stat.size > 1024;
  if (canCompress) baseHeaders.Vary = 'Accept-Encoding';
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
    if (!match || (match[1] === '' && match[2] === '')) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return true;
    }
    let start;
    let end;
    if (match[1] === '') {
      const suffix = Number.parseInt(match[2], 10);
      start = Math.max(0, stat.size - suffix);
      end = stat.size - 1;
    } else {
      start = Number.parseInt(match[1], 10);
      end = match[2] === '' ? stat.size - 1 : Math.min(Number.parseInt(match[2], 10), stat.size - 1);
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= stat.size) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return true;
    }
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return true;
  }
  if (canCompress && /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) {
    const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
    let compressed = compressedStaticCache.get(cacheKey);
    if (!compressed) {
      compressed = zlib.gzipSync(fs.readFileSync(filePath), { level: 6 });
      if (compressedStaticCache.size >= 80) compressedStaticCache.clear();
      compressedStaticCache.set(cacheKey, compressed);
    }
    res.writeHead(200, {
      ...baseHeaders,
      'Content-Encoding': 'gzip',
      'Content-Length': compressed.length,
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(compressed);
    return true;
  }
  res.writeHead(200, { ...baseHeaders, 'Content-Length': stat.size });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function serveStatic(req, res, pathname) {
  if (pathname === '/') {
    return serveFile(req, res, path.join(config.publicDir, 'index.html'));
  }
  if (pathname.startsWith('/uploads/')) {
    const viewer = userFromRequest(store, req);
    if (!viewer) {
      res.writeHead(401, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('请先登录后查看图片。');
      return true;
    }
    const privateDrawing = (store.db.drawings || []).find((drawing) =>
      [...(drawing.feedbacks || []), ...(drawing.deliveries || [])].some(
        (item) => item.image === pathname,
      ),
    );
    if (
      privateDrawing &&
      viewer.id !== privateDrawing.userId &&
      viewer.id !== privateDrawing.winnerId
    ) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('这是发布者与中选者之间的私密图像。');
      return true;
    }
    const filePath = safeJoin(path.join(config.dataDir, 'uploads'), pathname.slice('/uploads/'.length));
    if (filePath && serveFile(req, res, filePath, { immutable: true })) return true;
    return false;
  }
  if (pathname.startsWith('/demo/')) {
    const filePath = safeJoin(path.join(config.publicDir, 'demo'), pathname.slice('/demo/'.length));
    if (filePath && serveFile(req, res, filePath, { immutable: true })) return true;
    return false;
  }
  const filePath = safeJoin(config.publicDir, pathname.slice(1));
  if (filePath && serveFile(req, res, filePath)) return true;
  if (!path.extname(pathname)) {
    return serveFile(req, res, path.join(config.publicDir, 'index.html'));
  }
  return false;
}

function parseUrl(req) {
  try {
    return new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return new URL(req.url, 'http://localhost');
  }
}

const server = http.createServer(async (req, res) => {
  const url = parseUrl(req);
  const pathname = url.pathname;

  if (!isSafeOrigin(req)) {
    sendJson(res, 403, { ok: false, error: '跨站请求已被拦截。', code: 'csrf' });
    return;
  }

  if (pathname === '/api/health') {
    sendJson(res, 200, { ok: true, time: nowIso(), stats: publicStats(store) });
    return;
  }

  if (pathname.startsWith('/api/')) {
    const method = req.method;
    const needsBody = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method);
    if (needsBody && !String(req.headers['content-type'] || '').includes('application/json')) {
      sendJson(res, 415, { ok: false, error: '请求必须使用 JSON 格式。', code: 'content_type' });
      return;
    }
    try {
      const body = needsBody ? await readBody(req, Math.ceil(config.uploadMaxBytes * 1.4) + 1024 * 1024) : {};
      const ctx = {
        req,
        res,
        pathname,
        query: url.searchParams,
        params: {},
        body,
        user: null,
        store,
        config,
        ip: getClientIp(req),
        status: 200,
      };
      const result = await dispatch(ctx);
      if (!res.writableEnded) {
        sendJson(res, ctx.status || 200, result === undefined ? { ok: true } : result);
      }
    } catch (error) {
      if (!res.writableEnded) sendError(res, error);
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  try {
    if (serveStatic(req, res, pathname)) return;
  } catch (error) {
    console.error('[static]', error);
  }
  res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<h1>404 · 这片海域还没有画</h1><p><a href="/">回到初屿</a></p>');
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n端口 ${config.port} 已被占用。请关闭占用程序，或运行：\n  $env:HUIYU_PORT=3001; node server.js\n`);
    process.exit(1);
  }
  throw error;
});

function maintenance() {
  try {
    const changedSessions = expireStaleSessions(store);
    const demoted = sweepInactiveModerators(store);
    const purged = cleanupUnstartedPending(store);
    const now = Date.now();
    let codesChanged = false;
    for (const [phone, record] of Object.entries(store.db.codes)) {
      if (new Date(record.expiresAt).getTime() + 86400000 < now) {
        delete store.db.codes[phone];
        codesChanged = true;
      }
    }
    if (changedSessions || codesChanged || purged) store.save();
    if (demoted) console.log(`[维护] ${demoted} 个闲置审核员资格已失效。`);
    if (purged) console.log(`[维护] ${purged} 个超过期限仍未开始打卡的预备岛民已自动清除。`);
  } catch (error) {
    console.error('[maintenance]', error);
  }
}

sweepInactiveModerators(store);
cleanupUnstartedPending(store);
expireStaleSessions(store);
store.save();
registerRoutes();

setInterval(maintenance, 30 * 60 * 1000).unref();
setInterval(() => {
  if (releaseExpiredExecutions(store)) store.save();
}, 60 * 1000).unref();
setInterval(() => {
  settleDrawings(store);
}, 30 * 1000).unref();

server.listen(config.port, config.host, () => {
  console.log('');
  console.log('  初屿 · Huiyu');
  console.log('  ────────────────────────────────');
  console.log(`  本地地址   http://127.0.0.1:${config.port}`);
  console.log(`  数据目录   ${config.dataDir}`);
  console.log(`  屿主账号   ${config.admin.username}`);
  console.log(`  初始密码   ${config.admin.password}`);
  console.log('  ────────────────────────────────');
  console.log('  首次登录后请立即修改密码。');
  console.log('');
});

function shutdown() {
  try {
    store.save();
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
