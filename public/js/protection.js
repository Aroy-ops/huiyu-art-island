import { state } from './store.js';
import { toast } from './ui.js';

/**
 * 浏览器端的防截屏只能做“威慑 + 追溯”，不能真正阻止系统截图/录屏。
 * 屿主完全不启用；其他角色启用右键/拖拽/复制/打印限制、切窗模糊和账号水印。
 */

let installed = false;
let watermark = null;
let blurTimer = 0;
let hideReason = '';

function isOwner() {
  return Boolean(state.me && state.me.role === 'admin');
}

function watermarkText() {
  if (state.me) {
    return `${state.me.nickname} · @${state.me.username} · 绘屿 · 禁止截屏`;
  }
  return '访客 · 绘屿 · 请先登岛';
}

function makeWatermark() {
  const text = watermarkText();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="210" viewBox="0 0 360 210">
    <text x="180" y="110" fill="rgba(28,26,22,0.11)" font-family="serif" font-size="13"
      text-anchor="middle" transform="rotate(-24 180 110)">${text.replace(/[<>&"']/g, '')}</text>
    <text x="180" y="132" fill="rgba(28,26,22,0.06)" font-family="serif" font-size="9"
      text-anchor="middle" transform="rotate(-24 180 110)">HUIYU · ${new Date().toLocaleDateString('zh-CN')}</text>
  </svg>`;
  watermark.style.backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}

function ensureWatermark() {
  if (!watermark) {
    watermark = document.createElement('div');
    watermark.id = 'huiyu-watermark';
    watermark.setAttribute('aria-hidden', 'true');
    document.body.appendChild(watermark);
  }
  watermark.hidden = false;
  makeWatermark();
}

function removeWatermark() {
  if (watermark) watermark.hidden = true;
  document.body.classList.remove('protect-content', 'privacy-blur');
}

function isFormField(target) {
  return target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]');
}

function blockEvent(event, message) {
  if (isOwner()) return;
  event.preventDefault();
  event.stopPropagation();
  if (message) toast(message, 'error');
}

function onContextMenu(event) {
  if (isOwner() || isFormField(event.target)) return;
  blockEvent(event, '本站内容禁止右键保存或截图外传。');
}

function onDragStart(event) {
  if (isOwner()) return;
  if (event.target.closest('img, .work-canvas, .gallery-card')) {
    blockEvent(event);
  }
}

function onCopy(event) {
  if (isOwner() || isFormField(event.target)) return;
  blockEvent(event, '内容已受保护，复制会被记录。');
}

function onKeyDown(event) {
  if (isOwner()) return;
  const key = String(event.key || '').toLowerCase();
  if ((event.ctrlKey || event.metaKey) && ['s', 'p'].includes(key)) {
    blockEvent(event, '本站禁止保存和打印页面。');
    return;
  }
  if (event.key === 'PrintScreen') {
    // Windows 下多数浏览器可以捕获键事件，但无法保证阻止系统截图。
    event.preventDefault();
    toast('截屏会被账号水印追溯。', 'error');
  }
}

function onPrintScreenUp(event) {
  if (isOwner()) return;
  if (event.key === 'PrintScreen') toast('截屏会被账号水印追溯。', 'error');
}

function blurContent(reason) {
  if (isOwner()) return;
  hideReason = reason;
  document.body.classList.add('privacy-blur');
  const overlay = document.getElementById('huiyu-privacy-screen');
  if (overlay) {
    overlay.hidden = false;
    overlay.querySelector('[data-privacy-reason]').textContent =
      reason === 'print' ? '打印预览已隐藏内容' : '页面暂时隐藏，点击回到绘屿';
  }
}

function clearBlur() {
  document.body.classList.remove('privacy-blur');
  const overlay = document.getElementById('huiyu-privacy-screen');
  if (overlay) overlay.hidden = true;
}

function installPrivacyScreen() {
  if (document.getElementById('huiyu-privacy-screen')) return;
  const overlay = document.createElement('div');
  overlay.id = 'huiyu-privacy-screen';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="privacy-screen__card">
      <span class="privacy-screen__seal">绘</span>
      <strong>内容已隐藏</strong>
      <p data-privacy-reason>页面暂时隐藏，点击回到绘屿</p>
      <button class="btn btn--cinnabar btn--small" type="button" data-privacy-return>回到绘屿</button>
    </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('[data-privacy-return]').addEventListener('click', clearBlur);
}

function onBlur() {
  if (isOwner()) return;
  clearTimeout(blurTimer);
  blurTimer = window.setTimeout(() => blurContent('blur'), 450);
}

function onFocus() {
  clearTimeout(blurTimer);
  if (!document.body.classList.contains('privacy-blur')) return;
  if (hideReason !== 'print') clearBlur();
}

function onVisibilityChange() {
  if (isOwner()) return;
  if (document.visibilityState === 'hidden') blurContent('hidden');
  else clearBlur();
}

function onBeforePrint() {
  if (isOwner()) return;
  blurContent('print');
}

function onAfterPrint() {
  clearBlur();
}

function install() {
  if (installed) return;
  installed = true;
  document.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('dragstart', onDragStart);
  document.addEventListener('copy', onCopy);
  document.addEventListener('cut', onCopy);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onPrintScreenUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('beforeprint', onBeforePrint);
  window.addEventListener('afterprint', onAfterPrint);
  installPrivacyScreen();
}

export function applyProtection() {
  install();
  if (isOwner()) {
    removeWatermark();
    clearBlur();
  } else {
    document.body.classList.add('protect-content');
    ensureWatermark();
  }
}
