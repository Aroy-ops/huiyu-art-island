function rgba(hex, alpha) {
  const value = String(hex || '#000000').replace('#', '');
  if (value.length !== 6) return `rgba(0,0,0,${alpha})`;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function applyAppearance(appearance) {
  if (!appearance) return;
  const isDefault =
    appearance.backgroundColor === '#050506' &&
    appearance.cardColor === '#0c0c0f' &&
    appearance.textColor === '#f1e9da' &&
    appearance.mutedColor === '#a89f92' &&
    appearance.accentColor === '#c9bca7' &&
    Number(appearance.radius) === 3 &&
    !appearance.heroImage;
  if (isDefault) {
    const old = document.getElementById('huiyu-appearance');
    if (old) old.textContent = '';
    return;
  }
  let style = document.getElementById('huiyu-appearance');
  if (!style) {
    style = document.createElement('style');
    style.id = 'huiyu-appearance';
    document.head.appendChild(style);
  }
  const {
    backgroundColor,
    cardColor,
    textColor,
    mutedColor,
    accentColor,
    radius,
    heroImage,
  } = appearance;
  const hero = heroImage
    ? `.hero {
        background:
          linear-gradient(90deg, ${backgroundColor} 0%, ${rgba(backgroundColor, 0.84)} 52%, ${rgba(backgroundColor, 0.25)} 100%),
          url("${String(heroImage).replace(/"/g, '')}") right bottom / contain no-repeat,
          ${backgroundColor} !important;
      }`
    : '';
  style.textContent = `
    :root {
      --paper: ${backgroundColor};
      --paper-deep: ${backgroundColor};
      --paper-light: ${cardColor};
      --card: ${cardColor};
      --ink: ${textColor};
      --ink-2: ${textColor};
      --ink-soft: ${mutedColor};
      --ink-faint: ${mutedColor};
      --line: ${rgba(textColor, 0.14)};
      --line-strong: ${rgba(textColor, 0.28)};
      --cinnabar: ${accentColor};
      --ochre: ${accentColor};
      --radius: ${radius}px;
      --radius-sm: ${Math.max(1, Math.round(radius * 0.7))}px;
      --radius-lg: ${Math.round(radius * 1.6)}px;
    }
    body { background: ${backgroundColor} !important; color: ${textColor} !important; }
    .card, .modal, .dropdown, .bell-panel, .wish-card, .job-card, .job-application,
    .teaching-card, .profile-hero, .admin-stat, .gallery-card, .work-info,
    .settings-section, .today-panel, .bestowal-card, .execution-card, .worship-stage {
      background: ${cardColor} !important;
      border-color: ${rgba(textColor, 0.14)} !important;
    }
    .site-header { background: ${rgba(backgroundColor, 0.92)} !important; }
    .site-header .nav-link,
    .site-header .brand-name,
    .site-header .brand-en,
    .site-header .icon-btn,
    .site-header .user-chip,
    .site-header .header-search input { color: ${textColor} !important; }
    .site-header .header-search input { border-color: ${rgba(textColor, 0.3)} !important; background: ${rgba(textColor, 0.06)} !important; }
    .site-header .header-search input::placeholder { color: ${rgba(textColor, 0.55)} !important; }
    .site-header .header-actions .btn { color: ${textColor} !important; border-color: ${rgba(textColor, 0.3)} !important; background: transparent !important; }
    .site-header .nav-link.is-active { color: ${textColor} !important; background: ${rgba(textColor, 0.12)} !important; border-color: ${rgba(textColor, 0.35)} !important; }
    .site-footer { background: ${backgroundColor} !important; }
    .btn--cinnabar { background: ${accentColor} !important; border-color: ${accentColor} !important; color: ${backgroundColor} !important; }
    .btn { border-radius: ${radius}px !important; }
    .hero-title { color: ${textColor} !important; }
    ${hero}
  `;
}
