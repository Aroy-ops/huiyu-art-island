'use strict';

const config = require('./config');

const cache = new Map();
const CACHE_MS = 24 * 60 * 60 * 1000;
const TEST_GEO = {
  // TEST-NET-3，仅用于自动化测试，不会分配给真实用户。
  '203.0.113.10': { country: '中国', region: '北京', city: '北京', lat: 39.9042, lon: 116.4074 },
  '203.0.113.11': { country: '中国', region: '上海', city: '上海', lat: 31.2304, lon: 121.4737 },
  '203.0.113.12': { country: '中国', region: '广东', city: '广州', lat: 23.1291, lon: 113.2644 },
  '198.51.100.10': { country: '中国', region: '北京', city: '北京', lat: 39.9042, lon: 116.4074 },
  '198.51.100.11': { country: '中国', region: '北京', city: '北京', lat: 39.9142, lon: 116.4174 },
  '198.51.100.12': { country: '中国', region: '北京', city: '北京', lat: 39.9242, lon: 116.4274 },
};

function isPrivateIp(ip) {
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.startsWith('fc') ||
    ip.startsWith('fd') ||
    ip.startsWith('fe80:')
  );
}

async function lookupIp(ip) {
  if (!ip || isPrivateIp(ip)) return null;
  if (TEST_GEO[ip]) return { ...TEST_GEO[ip], source: 'test' };
  if (!config.geoLookup) return null;
  const cached = cache.get(ip);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.geo;

  try {
    const response = await fetch(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,region,city,latitude,longitude`,
      { signal: AbortSignal.timeout(1800) },
    );
    if (!response.ok) {
      cache.set(ip, { at: Date.now(), geo: null });
      return null;
    }
    const data = await response.json();
    if (!data || data.success === false || !Number.isFinite(data.latitude) || !Number.isFinite(data.longitude)) {
      cache.set(ip, { at: Date.now(), geo: null });
      return null;
    }
    const geo = {
      country: String(data.country || ''),
      region: String(data.region || ''),
      city: String(data.city || ''),
      lat: Number(data.latitude),
      lon: Number(data.longitude),
    };
    cache.set(ip, { at: Date.now(), geo });
    return geo;
  } catch {
    // 地理查询失败时宁可漏判，也不要把正常移动的用户误封。
    cache.set(ip, { at: Date.now(), geo: null });
    return null;
  }
}

module.exports = { lookupIp, isPrivateIp };
