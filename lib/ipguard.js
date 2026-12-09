'use strict';

const EARTH_RADIUS_KM = 6371;

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function distanceKm(a, b) {
  if (!a || !b) return 0;
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function differentRegion(a, b) {
  if (!a || !b) return false;
  if (a.country && b.country && a.country !== b.country) return true;
  return Boolean(a.region && b.region && a.region !== b.region);
}

/**
 * 只有“跨省/跨国 + 距离足够远 + 时间上不可能到达”才自动封禁。
 * 同城、同省、运营商换 IP、地铁/商场 Wi-Fi 切换都不封。
 */
function assessIpEvents(events, settings = {}) {
  const distinct = new Set(events.map((event) => event.ip)).size;
  const limit = Math.max(2, Number(settings.ipDistinctLimit) || 3);
  if (distinct < limit) {
    return { ban: false, reason: '', distanceKm: 0, speedKmh: 0 };
  }
  const minDistance = Math.max(50, Number(settings.ipMinDistanceKm) || 300);
  const maxSpeed = Math.max(300, Number(settings.ipMaxSpeedKmh) || 900);
  const geoEvents = events.filter((event) => event.geo && Number.isFinite(event.geo.lat));
  let maxDistance = 0;
  let maxSpeedSeen = 0;
  let pair = null;

  for (let i = 0; i < geoEvents.length; i += 1) {
    for (let j = i + 1; j < geoEvents.length; j += 1) {
      const a = geoEvents[i];
      const b = geoEvents[j];
      if (!differentRegion(a.geo, b.geo)) continue;
      const distance = distanceKm(a.geo, b.geo);
      if (distance < minDistance) continue;
      const minutes = Math.max(1, Math.abs(new Date(b.at).getTime() - new Date(a.at).getTime()) / 60000);
      const speed = (distance / minutes) * 60;
      if (distance > maxDistance) maxDistance = distance;
      if (speed > maxSpeedSeen) maxSpeedSeen = speed;
      if (speed >= maxSpeed) pair = { a, b, distance, speed };
    }
  }

  if (!pair) return { ban: false, reason: '', distanceKm: maxDistance, speedKmh: maxSpeedSeen };
  return {
    ban: true,
    distanceKm: Math.round(pair.distance),
    speedKmh: Math.round(pair.speed),
    reason: `检测到短时间跨省/跨国移动（相距约 ${Math.round(pair.distance)} 公里，推算时速约 ${Math.round(pair.speed)} 公里）。`,
  };
}

module.exports = { assessIpEvents, distanceKm };
