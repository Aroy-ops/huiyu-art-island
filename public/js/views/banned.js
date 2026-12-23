import { api } from '../api.js';
import { state, navigate, refreshMe } from '../store.js';
import { icon, escapeHtml, roleLabel, formatDate, relativeTime, toast, setBusy } from '../ui.js';

export async function renderBanned(root) {
  const me = state.me;
  const info = state.banInfo || {};
  let data = { appeals: [] };
  try {
    data = await api('/api/appeals/mine');
  } catch {
    // 封禁信息仍然可以显示；申诉列表失败不影响登录查看封禁原因。
  }
  if (!root.isConnected) return;
  const appeals = Array.isArray(data.appeals) ? data.appeals : [];
  const latest = appeals[0] || null;
  const pending = appeals.find((appeal) => appeal.status === 'pending');
  const roleText = info.byRole === 'system' ? '系统' : roleLabel(info.byRole || '');
  const byName = info.byName || me.bannedByName || '管理团队';
  const until = info.until || me.banUntil;
  const latestHtml = latest
    ? `<div class="banned-appeal-state is-${latest.status}">
        <div class="banned-appeal-state__head">
          <strong>${latest.status === 'pending' ? '申诉审核中' : latest.status === 'approved' ? '申诉已通过' : '申诉未通过'}</strong>
          <time>${relativeTime(latest.createdAt)}</time>
        </div>
        <p>${escapeHtml(latest.reason)}</p>
        ${latest.reviewNote ? `<span class="muted">审核说明：${escapeHtml(latest.reviewNote)}${latest.reviewedByName ? ` · ${escapeHtml(latest.reviewedByName)}` : ''}</span>` : ''}
      </div>`
    : '';
  root.innerHTML = `
    <div class="page container container--narrow banned-page">
      <section class="banned-card">
        <div class="banned-card__icon">${icon('lock')}</div>
        <span class="eyebrow">Account restricted</span>
        <h1>账号已被封禁</h1>
        <p class="muted">你仍然可以登录查看封禁信息、提交申诉和查看申诉进度，但暂时无法使用画廊、私信、打卡等功能。</p>
        <div class="banned-info-grid">
          <div><span>封禁原因</span><strong>${escapeHtml(info.reason || me.bannedReason || '未填写')}</strong></div>
          <div><span>封禁人</span><strong>${escapeHtml(byName)}${roleText ? `<small> · ${escapeHtml(roleText)}</small>` : ''}</strong></div>
          <div><span>封禁时间</span><strong>${formatDate(info.at || me.bannedAt, true) || '—'}</strong></div>
          ${until ? `<div><span>处刑到期时间</span><strong>${formatDate(until, true)}</strong></div>` : ''}
        </div>
      </section>
      <section class="banned-appeal-section">
        <div class="banned-appeal-head">
          <span class="eyebrow">Appeal</span>
          <h2>提交封号申诉</h2>
          <p class="muted">申诉会送到屿主和宰相，由他们决定是否撤销封号。</p>
        </div>
        ${latestHtml}
        ${
          pending
            ? `<div class="banned-pending-note">${icon('clock')} 你的申诉正在审核中，请耐心等待。</div>`
            : `<form class="wish-form banned-appeal-form" data-appeal-form>
                <div class="field">
                  <label for="banned-appeal-reason">申诉说明 <span class="req">*</span></label>
                  <textarea class="textarea" id="banned-appeal-reason" name="reason" rows="5" maxlength="1000" placeholder="请说明你认为封号有误的原因，或补充需要屿主和宰相了解的情况…" required></textarea>
                </div>
                <div class="form-error" hidden></div>
                <div class="form-actions">
                  <button class="btn btn--cinnabar" type="submit">${icon('send')} 提交申诉</button>
                  <span class="field-hint">提交后会通知宰相和屿主</span>
                </div>
              </form>`
        }
      </section>
      <div class="banned-footer">
        <button class="btn btn--ghost btn--small" type="button" data-banned-logout>退出登录</button>
      </div>
    </div>`;
  const form = root.querySelector('[data-appeal-form]');
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const reason = form.reason.value.trim();
      const box = form.querySelector('.form-error');
      if (reason.length < 5) {
        box.textContent = '请至少写 5 个字说明申诉原因。';
        box.hidden = false;
        form.reason.focus();
        return;
      }
      box.hidden = true;
      const button = form.querySelector('button[type="submit"]');
      setBusy(button, true, '提交中…');
      try {
        await api('/api/appeals', { method: 'POST', body: { reason } });
        toast('申诉已提交，等待屿主或宰相审核。', 'success');
        await renderBanned(root);
      } catch (error) {
        box.textContent = error.message;
        box.hidden = false;
        setBusy(button, false);
      }
    });
  }
  const logout = root.querySelector('[data-banned-logout]');
  if (logout) {
    logout.addEventListener('click', async () => {
      logout.disabled = true;
      try {
        await api('/api/auth/logout', { method: 'POST', body: {} });
        await refreshMe();
        navigate('/login', { replace: true });
      } catch (error) {
        toast(error.message, 'error');
        logout.disabled = false;
      }
    });
  }
}
