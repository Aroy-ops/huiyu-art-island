const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  'arrow-left': '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  shield: '<path d="M12 3 5 6v5c0 5 3.5 8 7 10 3.5-2 7-5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a1.7 1.7 0 0 0-1.6-1H1.3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 3 8.6a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 7 4.6h.1A1.7 1.7 0 0 0 8.6 3V2.9a2 2 0 1 1 4 0V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.6 1h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6"/><path d="M10 11v6M14 11v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="M3 3l18 18"/><path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4.2M6.3 6.3A17.9 17.9 0 0 0 2 12s3.5 7 10 7a10.8 10.8 0 0 0 4.7-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  'lock-open': '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-1.6"/>',
  video: '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 10 6-4v12l-6-4Z"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  spark: '<path d="m12 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5 4 4 0 0 0-4-4Z"/><circle cx="7.5" cy="10.5" r=".8"/><circle cx="9" cy="6.5" r=".8"/><circle cx="14" cy="6" r=".8"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  external: '<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  inbox: '<path d="M4 4h16v16H4z"/><path d="M4 14h4l2 3h4l2-3h4"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>',
  crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 12H5Z"/>',
};

export function icon(name, className = '') {
  const body = ICONS[name] || ICONS.spark;
  return `<svg class="icon ${className}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

export function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

export function categoryName(category) {
  return { fanart: '同人', oc: 'OC', art: '艺术' }[category] || category;
}

export function roleLabel(role) {
  return { pending: '预备岛民', member: '岛民', moderator: '审核员', teacher: '教师', lord: '封臣', chancellor: '宰相', admin: '屿主' }[role] || role;
}

export function roleBadge(role) {
  const cls = role === 'admin' ? 'role-badge--admin' : role === 'chancellor' ? 'role-badge--chancellor' : role === 'lord' ? 'role-badge--lord' : role === 'teacher' ? 'role-badge--teacher' : role === 'moderator' ? 'role-badge--moderator' : role === 'pending' ? 'role-badge--pending' : '';
  return `<span class="role-badge ${cls}">${escapeHtml(roleLabel(role))}</span>`;
}

export function roleBadges(user) {
  if (!user) return '';
  const roles = [...new Set([user.role, ...(Array.isArray(user.positions) ? user.positions : [])].filter(Boolean))];
  return roles.map((role) => roleBadge(role)).join(' ');
}

export function statusChip(status) {
  const label = { approved: '已通过', pending: '待审核', rejected: '已驳回', archived: '已归档' }[status] || status;
  return `<span class="status-chip status-chip--${escapeHtml(status)}">${escapeHtml(label)}</span>`;
}

export function avatarHtml(user, size = '') {
  if (!user) return '';
  const hue = Number.isFinite(Number(user.hue)) ? Number(user.hue) : 20;
  const name = String(user.nickname || '?');
  const first = Array.from(name)[0] || '?';
  const profileAttr = user.id && user.role !== 'admin'
    ? ` data-profile-user="${escapeHtml(user.id)}"`
    : '';
  if (user.avatar) {
    return `<img class="avatar avatar--image ${size}"${profileAttr} style="--hue:${hue}" src="${escapeHtml(user.avatar)}" alt="${escapeHtml(name)}" title="${escapeHtml(name)}" loading="lazy">`;
  }
  return `<span class="avatar ${size}"${profileAttr} style="--hue:${hue}" title="${escapeHtml(name)}">${escapeHtml(first)}</span>`;
}

export function formatDate(iso, withTime = false) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const options = withTime
    ? { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
    : { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' };
  return new Intl.DateTimeFormat('zh-CN', options).format(date).replace(/\//g, '.');
}

export function relativeTime(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return '';
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 30 * 86400 * 1000) return `${Math.floor(diff / 86400000)} 天前`;
  return formatDate(iso);
}

export function truncate(text, max = 80) {
  const value = String(text || '');
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function toast(message, type = 'default') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const node = document.createElement('div');
  node.className = `toast ${type === 'error' ? 'toast--error' : type === 'success' ? 'toast--success' : ''}`;
  node.innerHTML = `${icon(type === 'error' ? 'alert' : type === 'success' ? 'check' : 'spark')}<span></span>`;
  node.querySelector('span').textContent = message;
  root.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 260);
  }, 3400);
}

export function openModal({ title = '', subtitle = '', body = '', footer = '', wide = false, onMount = null } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${wide ? 'modal--wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-head">
        <div>
          <h3>${escapeHtml(title)}</h3>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <button class="modal-close" type="button" aria-label="关闭">${icon('close')}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.getElementById('modal-root').appendChild(backdrop);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector('.modal-close').addEventListener('click', close);
  if (typeof onMount === 'function') onMount(backdrop.querySelector('.modal'), close);
  const focusable = backdrop.querySelector('textarea, input, button.btn--cinnabar, button');
  if (focusable) setTimeout(() => focusable.focus(), 30);
  return { close, element: backdrop };
}

export function openAnnouncementDialog({
  title = '社区公告',
  subtitle = '',
  content = '',
  confirmText = '我已知晓',
  onConfirm = null,
} = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'announcement-overlay';
  const titleId = `announcement-dialog-title-${Date.now()}`;
  overlay.innerHTML = `
    <div class="announcement-card" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
      <div class="announcement-card__header">
        <div class="announcement-card__icon" aria-hidden="true">${icon('bell')}</div>
        <div class="announcement-card__heading">
          <span class="announcement-card__eyebrow">社区公告 · NOTICE</span>
          <h2 id="${titleId}">${escapeHtml(title)}</h2>
        </div>
        <button class="announcement-card__close" type="button" aria-label="关闭公告" data-announcement-close>${icon('close')}</button>
      </div>
      ${subtitle ? `<p class="announcement-card__meta">${escapeHtml(subtitle)}</p>` : ''}
      <div class="announcement-card__message">${escapeHtml(content).replace(/\n/g, '<br>')}</div>
      <div class="announcement-card__actions">
        <button class="announcement-card__button announcement-card__button--primary" type="button" data-announcement-accept>
          ${icon('check')}<span>${escapeHtml(confirmText)}</span>
        </button>
      </div>
    </div>`;
  document.getElementById('modal-root').appendChild(overlay);

  let closed = false;
  const acceptButton = overlay.querySelector('[data-announcement-accept]');
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const accept = async () => {
    if (closed || acceptButton.disabled) return;
    acceptButton.disabled = true;
    try {
      if (typeof onConfirm === 'function') await onConfirm();
    } finally {
      close();
    }
  };
  document.addEventListener('keydown', onKey);
  overlay.querySelector('[data-announcement-close]').addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  acceptButton.addEventListener('click', accept);
  requestAnimationFrame(() => acceptButton.focus());
  return { close, element: overlay };
}

export function confirmDialog({
  title,
  message,
  confirmText = '确认',
  cancelText = '取消',
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    const titleId = `confirm-dialog-title-${Date.now()}`;
    const messageId = `confirm-dialog-message-${Date.now()}`;
    const isDelete = /删除|移除|撤回|清除/.test(title);
    const iconName = isDelete ? 'trash' : danger ? 'alert' : 'check';
    overlay.innerHTML = `
      <div class="confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="${titleId}" aria-describedby="${messageId}">
        <button class="confirm-card__dismiss" type="button" aria-label="关闭" data-cancel>${icon('close')}</button>
        <div class="confirm-card__icon" aria-hidden="true">${icon(iconName)}</div>
        <h2 class="confirm-card__title" id="${titleId}">${escapeHtml(title)}</h2>
        <p class="confirm-card__message" id="${messageId}">${escapeHtml(message || '')}</p>
        <div class="confirm-card__actions">
          <button class="confirm-card__button confirm-card__button--primary" type="button" data-confirm>${escapeHtml(confirmText)}</button>
          <button class="confirm-card__button confirm-card__button--secondary" type="button" data-cancel>${escapeHtml(cancelText)}</button>
        </div>
      </div>`;
    document.getElementById('modal-root').appendChild(overlay);
    let settled = false;
    const onKey = (event) => {
      if (event.key === 'Escape') finish(false);
    };
    const finish = (value) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(value);
    };
    document.addEventListener('keydown', onKey);
    overlay.querySelectorAll('[data-cancel]').forEach((button) => {
      button.addEventListener('click', () => finish(false));
    });
    overlay.querySelector('[data-confirm]').addEventListener('click', () => finish(true));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(false);
    });
    const firstCancel = overlay.querySelector('[data-cancel]');
    requestAnimationFrame(() => {
      if (overlay.isConnected) firstCancel.focus();
    });
  });
}

export function promptDialog({
  title,
  message = '',
  label = '审核意见',
  placeholder = '写一句原因…',
  required = false,
  confirmText = '提交',
  multiline = true,
  maxLength = 500,
} = {}) {
  return new Promise((resolve) => {
    const input = multiline
      ? `<textarea class="textarea" name="note" maxlength="${maxLength}" placeholder="${escapeHtml(placeholder)}"></textarea>`
      : `<input class="input" name="note" maxlength="${maxLength}" placeholder="${escapeHtml(placeholder)}">`;
    const modal = openModal({
      title,
      body: `
        ${message ? `<p style="margin-bottom:14px" class="muted">${escapeHtml(message)}</p>` : ''}
        <label class="field">
          <span class="field-label">${escapeHtml(label)}${required ? ' <span class="req">*</span>' : ''}</span>
          ${input}
          <span class="field-error" data-error></span>
        </label>`,
      footer: `
        <button class="btn btn--ghost btn--small" data-cancel type="button">取消</button>
        <button class="btn btn--cinnabar btn--small" data-confirm type="button">${escapeHtml(confirmText)}</button>`,
      onMount(element, close) {
        const field = element.querySelector('[name="note"]');
        const error = element.querySelector('[data-error]');
        element.querySelector('[data-cancel]').addEventListener('click', () => {
          close();
          resolve(null);
        });
        const submit = () => {
          const value = field.value.trim();
          if (required && !value) {
            error.textContent = '请填写这一段内容。';
            field.focus();
            return;
          }
          close();
          resolve(value);
        };
        element.querySelector('[data-confirm]').addEventListener('click', submit);
        field.addEventListener('keydown', (event) => {
          if (!multiline && event.key === 'Enter') {
            event.preventDefault();
            submit();
          }
        });
      },
    });
    modal.element.addEventListener('click', (event) => {
      if (event.target === modal.element) resolve(null);
    });
  });
}

export function lightbox(src, alt = '') {
  const node = document.createElement('div');
  node.className = 'lightbox';
  node.innerHTML = `<button class="lightbox__close" type="button" aria-label="关闭">${icon('close')}</button><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
  document.body.appendChild(node);
  const close = () => {
    document.removeEventListener('keydown', onKey);
    node.remove();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  node.addEventListener('click', (event) => {
    if (event.target !== node && !event.target.closest('.lightbox__close')) return;
    close();
  });
}

export function dropzoneMarkup({ label = '上传绘画记录', hint = 'JPG / PNG / WebP，单张不超过 8MB', aspect = '' } = {}) {
  return `
    <div class="dropzone" data-dropzone ${aspect ? `style="min-height:${aspect}"` : ''}>
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="${escapeHtml(label)}">
      <div class="dz-empty">
        <span class="dropzone__icon">${icon('plus')}</span>
        <span class="dropzone__hint">${escapeHtml(hint)}</span>
      </div>
      <div class="dropzone__preview" hidden>
        <img alt="预览">
        <button class="dropzone__replace" type="button" aria-label="更换图片">${icon('plus')}</button>
      </div>
    </div>`;
}

export function initDropzone(root, { onChange = null, thumb = false, maxEdge = 1800, quality = 0.88 } = {}) {
  if (!root || root.dataset.ready === '1') return;
  root.dataset.ready = '1';
  const input = root.querySelector('input[type="file"]');
  const preview = root.querySelector('.dropzone__preview');
  const previewImg = preview.querySelector('img');
  const replace = preview.querySelector('.dropzone__replace');

  const setBusy = (busy) => {
    root.classList.toggle('is-busy', busy);
    root.style.pointerEvents = busy ? 'none' : '';
  };

  const handleFile = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file, { maxEdge, quality });
      root.dataset.value = dataUrl;
      if (thumb) {
        try {
          root.dataset.thumb = await imageDataUrlToThumb(dataUrl);
        } catch {
          delete root.dataset.thumb;
        }
      } else {
        delete root.dataset.thumb;
      }
      previewImg.src = dataUrl;
      preview.hidden = false;
      root.classList.add('has-image');
      if (onChange) onChange(dataUrl);
    } catch (error) {
      toast(error.message || '图片处理失败。', 'error');
    } finally {
      setBusy(false);
    }
  };

  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    handleFile(file);
    input.value = '';
  });
  replace.addEventListener('click', (event) => {
    event.stopPropagation();
    input.click();
  });
  root.addEventListener('click', (event) => {
    if (event.target.closest('.dropzone__replace')) return;
    input.click();
  });
  for (const eventName of ['dragenter', 'dragover']) {
    root.addEventListener(eventName, (event) => {
      event.preventDefault();
      root.classList.add('is-drag');
    });
  }
  for (const eventName of ['dragleave', 'drop']) {
    root.addEventListener(eventName, (event) => {
      event.preventDefault();
      root.classList.remove('is-drag');
    });
  }
  root.addEventListener('drop', (event) => {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    handleFile(file);
  });
}

export function getDropzoneValue(root) {
  return root ? root.dataset.value || '' : '';
}

export function resetDropzone(root) {
  if (!root) return;
  const input = root.querySelector('input[type="file"]');
  const preview = root.querySelector('.dropzone__preview');
  if (input) input.value = '';
  if (preview) preview.hidden = true;
  delete root.dataset.value;
  root.classList.remove('has-image');
}

export function fileToRawDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败。'));
    reader.readAsDataURL(file);
  });
}

export async function videoFileToCoverDataUrl(file, second = 1) {
  if (!file || !String(file.type || '').startsWith('video/')) return '';
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
  document.body.appendChild(video);
  try {
    const dataUrl = await new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const finish = (value = '') => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const capture = () => {
        if (settled) return;
        try {
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (!width || !height) return finish('');
          const max = 1600;
          const scale = Math.min(1, max / Math.max(width, height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const context = canvas.getContext('2d');
          if (!context) return finish('');
          context.fillStyle = '#0c0c0f';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          finish(canvas.toDataURL('image/jpeg', 0.86));
        } catch {
          finish('');
        }
      };
      let started = false;
      const seekAndCapture = () => {
        if (settled || started) return;
        started = true;
        const duration = Number.isFinite(video.duration) ? video.duration : second;
        const target = duration > second ? second : Math.max(0, duration / 2);
        if (Math.abs(video.currentTime - target) < 0.04) {
          requestAnimationFrame(capture);
          return;
        }
        let captured = false;
        video.addEventListener(
          'seeked',
          () => {
            if (captured) return;
            captured = true;
            requestAnimationFrame(capture);
          },
          { once: true },
        );
        try {
          video.currentTime = target;
        } catch {
          finish('');
          return;
        }
        // 某些手机浏览器不会对本地视频触发 seeked，稍后直接截取当前帧。
        window.setTimeout(() => {
          if (!captured) {
            captured = true;
            capture();
          }
        }, 1800);
      };
      timer = window.setTimeout(() => finish(''), 8000);
      video.addEventListener('loadeddata', seekAndCapture, { once: true });
      video.addEventListener('error', () => finish(''), { once: true });
      video.src = url;
      video.load();
      window.setTimeout(() => {
        if (!settled && video.readyState >= 2) seekAndCapture();
      }, 1200);
    });
    return dataUrl;
  } finally {
    video.remove();
    URL.revokeObjectURL(url);
  }
}

export async function fileToDataUrl(file, { maxEdge = 1800, quality = 0.88 } = {}) {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件。');
  if (file.size > 25 * 1024 * 1024) throw new Error('原图不能超过 25MB，请压缩后再上传。');
  if (file.size < 1.2 * 1024 * 1024 && file.size > 0) {
    // 小图直接使用，避免二次压缩损失线条。
    return readAsDataUrl(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const max = maxEdge;
    const scale = Math.min(1, max / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
    const width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
    const height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#f7f1e6';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function imageDataUrlToThumb(dataUrl, { maxEdge = 420, quality = 0.75 } = {}) {
  const image = await loadImage(dataUrl);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return dataUrl;
  context.fillStyle = '#0c0c0f';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取图片失败，请重试。'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法识别这张图片，请更换文件。'));
    image.src = src;
  });
}

export function bindPasswordToggles(root = document) {
  root.querySelectorAll('[data-password-toggle]').forEach((button) => {
    if (button.dataset.bound === '1') return;
    button.dataset.bound = '1';
    const wrapper = button.closest('.password-wrap');
    const input = wrapper ? wrapper.querySelector('input') : null;
    if (!input) return;
    button.addEventListener('click', () => {
      const visible = input.type === 'text';
      input.type = visible ? 'password' : 'text';
      button.innerHTML = icon(visible ? 'eye' : 'eye-off');
      button.setAttribute('aria-label', visible ? '显示密码' : '隐藏密码');
      button.setAttribute('aria-pressed', String(!visible));
      input.focus({ preventScroll: true });
    });
  });
}

export function setBusy(button, busy, busyText = '处理中…') {
  if (!button) return;
  if (busy) {
    button.dataset.original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span><span>${escapeHtml(busyText)}</span>`;
  } else {
    button.disabled = false;
    if (button.dataset.original) {
      button.innerHTML = button.dataset.original;
      delete button.dataset.original;
    }
  }
}

export function showFormError(container, message) {
  if (!container) return;
  let node = container.querySelector('.form-error');
  if (!node) {
    node = document.createElement('div');
    node.className = 'form-error';
    node.setAttribute('role', 'alert');
    container.appendChild(node);
  }
  node.textContent = message || '';
  node.hidden = !message;
}

export function loadingBlock(text = '正在取画…') {
  return `<div class="loading-block"><span class="spinner"></span><span>${escapeHtml(text)}</span></div>`;
}

export function onboardingLockHtml(info, { title = '继续完成打卡后解锁', message = '', guest = false } = {}) {
  const approved = info ? info.approved || 0 : 0;
  const progress = guest ? null : info;
  const steps = [
    { days: 1, label: '看作品 / 排行 / 发布作品', done: progress && progress.canView && progress.canPublish, remain: progress ? Math.max(0, 1 - approved) : 1 },
    { days: 2, label: '点赞评论 / 上传馈赠 / 私信', done: progress && progress.canLike && progress.canComment && progress.canMessage, remain: progress ? Math.max(0, 2 - approved) : 2 },
    { days: 4, label: '教学 / 活动 / 标签 / 动态 / 人物', done: progress && progress.canCommunity, remain: progress ? Math.max(0, 4 - approved) : 4 },
    { days: 7, label: '全部板块', done: progress && progress.canFull, remain: progress ? progress.fullRemaining : 7 },
  ];
  return `
    <div class="onboarding-lock">
      <span class="onboarding-lock__seal">${icon('lock')}</span>
      <h2>${escapeHtml(guest ? '登录后完成七日淬炼解锁' : title)}</h2>
      <p>${escapeHtml(
        message ||
          (guest
            ? '登录后即可进入聊天大厅、查看馈赠和愿望池，也可以许愿、送恩赐和参与抽选。通过第 1 天打卡后可以看作品、排行和发布作品；第 2 天可以点赞评论、上传馈赠和私信；第 4 天解锁教学、活动、标签、动态、人物；第 7 天解锁全部板块。'
            : `你已通过 ${approved} 天打卡。登录后即可进入聊天大厅、查看馈赠和愿望池，也可以许愿、送恩赐和参与抽选。通过第 1 天打卡后可以看作品、排行和发布作品；第 2 天可以点赞评论、上传馈赠和私信；第 4 天解锁教学、活动、标签、动态、人物；第 7 天解锁全部板块。`),
      )}</p>
      <div class="unlock-steps">
        ${steps
          .map(
            (step) => `
              <div class="unlock-step ${step.done ? 'is-done' : ''}">
                <span class="unlock-step__day">${step.days} 天</span>
                <strong>${step.label}</strong>
                <span>${step.done ? '已解锁' : `还差 ${Math.max(0, step.remain)} 天`}</span>
              </div>`,
          )
          .join('')}
      </div>
      ${
        guest
          ? `<div class="onboarding-lock__actions">
              <a class="btn btn--cinnabar" href="#/register">申请登岛 ${icon('arrow-right')}</a>
              <a class="btn btn--ghost" href="#/login">已有账号，去登录</a>
            </div>`
          : `<a class="btn btn--cinnabar" href="#/studio">去完成今日打卡 ${icon('arrow-right')}</a>`
      }
    </div>`;
}

function emptyKindFor(title) {
  const text = String(title || '');
  const rules = [
    [/动态/, 'moments'],
    [/信箱|私信|信/, 'messages'],
    [/大厅/, 'lobby'],
    [/人物/, 'people'],
    [/标签/, 'tags'],
    [/活动/, 'events'],
    [/馈赠/, 'gifts'],
    [/习作|教学/, 'teaching'],
    [/岗位|申请/, 'jobs'],
    [/处刑/, 'execution'],
    [/愿望/, 'wishes'],
    [/收藏/, 'bookmarks'],
    [/打卡/, 'calendar'],
    [/画|作品|画廊/, 'gallery'],
  ];
  const found = rules.find(([pattern]) => pattern.test(text));
  return found ? found[1] : 'default';
}

const EMPTY_GLYPHS = {
  gallery: 'image',
  moments: 'spark',
  messages: 'inbox',
  lobby: 'send',
  people: 'user',
  tags: 'book',
  events: 'spark',
  gifts: 'heart',
  teaching: 'book',
  jobs: 'shield',
  execution: 'shield',
  wishes: 'heart',
  bookmarks: 'heart',
  calendar: 'clock',
  default: 'spark',
};

export function emptyBlock(title, message, action = '', kind = '') {
  const scene = kind || emptyKindFor(title);
  return `
    <div class="empty-scene empty-scene--${scene}">
      <div class="empty-art" aria-hidden="true">
        <i></i><i></i><i></i>
        <span class="empty-glyph">${icon(EMPTY_GLYPHS[scene] || 'spark')}</span>
        <i></i><i></i>
      </div>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
      ${action ? `<div class="empty-action">${action}</div>` : ''}
    </div>`;
}
