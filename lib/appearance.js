'use strict';

const DEFAULT_APPEARANCE = {
  backgroundColor: '#050506',
  cardColor: '#0c0c0f',
  textColor: '#f1e9da',
  mutedColor: '#a89f92',
  accentColor: '#c9bca7',
  radius: 3,
  heroTitle: '',
  heroImage: '',
  logo: '',
};

const LEGACY_COMIC_APPEARANCE = {
  backgroundColor: '#f2e8d5',
  cardColor: '#fffdf7',
  textColor: '#111111',
  mutedColor: '#5d564b',
  accentColor: '#df4938',
  radius: 0,
};

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function color(value, fallback) {
  return typeof value === 'string' && COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

function normalizeAppearance(input) {
  const source = input && typeof input === 'object' ? input : {};
  const isLegacyComic =
    Object.entries(LEGACY_COMIC_APPEARANCE).every(([key, value]) => source[key] === value) &&
    !source.heroImage &&
    !source.logo;
  if (isLegacyComic) return { ...DEFAULT_APPEARANCE };
  const radius = Number.parseInt(source.radius, 10);
  return {
    backgroundColor: color(source.backgroundColor, DEFAULT_APPEARANCE.backgroundColor),
    cardColor: color(source.cardColor, DEFAULT_APPEARANCE.cardColor),
    textColor: color(source.textColor, DEFAULT_APPEARANCE.textColor),
    mutedColor: color(source.mutedColor, DEFAULT_APPEARANCE.mutedColor),
    accentColor: color(source.accentColor, DEFAULT_APPEARANCE.accentColor),
    radius: Number.isFinite(radius) ? Math.max(0, Math.min(40, radius)) : DEFAULT_APPEARANCE.radius,
    heroTitle:
      typeof source.heroTitle === 'string' ? source.heroTitle.trim().slice(0, 120) : '',
    heroImage: typeof source.heroImage === 'string' ? source.heroImage.trim().slice(0, 500) : '',
    logo: typeof source.logo === 'string' ? source.logo.trim().slice(0, 500) : '',
  };
}

module.exports = { DEFAULT_APPEARANCE, normalizeAppearance };
