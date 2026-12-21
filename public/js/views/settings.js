import { api } from '../api.js';
import { state, navigate, refreshMe } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  roleBadge,
  formatDate,
  toast,
  setBusy,
  showFormError,
  loadingBlock,
  emptyBlock,
  confirmDialog,
  fileToDataUrl,
  bindPasswordToggles,
} from '../ui.js';

export async function renderSettings(root) {
  root.innerHTML = `<div class="page container">${loadingBlock('正在找你的岛民证…')}</div>`;
  const meData = await refreshMe();
  if (!meData) {
    navigate('/login?next=%2Fsettings', { replace: true });
    return;
  }
  if (!root.isConnected) return;
  const me = meData.user;
  const constants = meData.constants || {};
  const blocksData = await api('/api/blocks').catch(() => ({ blocks: [] }));

  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Account</span>
          <h1>账号设置</h1>
          <p>换一个称呼，改一次密码。你的画和记录都不会因此消失。</p>
        </div>
        <div class="page-head__side">${roleBadge(me.role)}</div>
      </div>
      <div class="settings-grid">
        <nav class="settings-nav" aria-label="设置分类">
          <button type="button" class="is-active" data-scroll="profile">个人资料</button>
          <button type="button" data-scroll="privacy">防骚扰</button>
          <button type="button" data-scroll="password">修改密码</button>
          <button type="button" data-scroll="account">账号信息</button>
        </nav>
        <div>
          <section class="settings-section" id="profile">
            <h3>个人资料</h3>
            <p>账号用于登录，永远不变；昵称是展示名，可以修改，但必须全站唯一。</p>
            <div class="profile-preview">
              ${avatarHtml(me, 'avatar--lg')}
              <div>
                <strong>${escapeHtml(me.nickname)}</strong>
                <span>@${escapeHtml(me.username || '')} · ${formatDate(me.createdAt)} 上岛</span>
              </div>
              <div class="profile-preview__avatar-actions">
                <input type="file" accept="image/jpeg,image/png,image/webp" data-avatar-input hidden>
                <button class="icon-btn" type="button" data-avatar-change aria-label="更换头像" title="更换头像">${icon('plus')}</button>
                ${me.avatar ? `<button class="link-btn" type="button" data-avatar-remove>移除</button>` : ''}
              </div>
            </div>
            <div class="rules-mini" style="margin-bottom:20px">
              <h4>${icon('image')}头像</h4>
              <ul><li>头像会出现在评论、私信和创作者页。</li><li>请使用自己的作品或有权使用的图片。</li></ul>
            </div>
            <form data-profile-form class="settings-form" style="grid-template-columns:1fr">
              <div class="field">
                <label for="set-nickname">昵称（展示名，唯一）</label>
                <input class="input" id="set-nickname" name="nickname" maxlength="16" value="${escapeHtml(me.nickname)}" required>
                <span class="field-hint">2–16 个字符，不能与任何人的账号或昵称相同。修改昵称不会改变登录账号。</span>
              </div>
              <div class="field">
                <label for="set-bio">简介</label>
                <textarea class="textarea" id="set-bio" name="bio" maxlength="160" placeholder="写一句关于你和画的话。">${escapeHtml(me.bio || '')}</textarea>
              </div>
              <div class="form-actions">
                <button class="btn btn--cinnabar" type="submit">保存资料</button>
              </div>
              <div class="form-error" hidden></div>
            </form>
          </section>

          <section class="settings-section" id="works-visibility">
            <h3>作品可见性</h3>
            <p>开启后，其他人无法在画廊、搜索、标签页和你的主页看到你的作品；你自己、屿主和审核员仍然可以看到。</p>
            <div class="switch-row" style="padding-top:0">
              <div><strong>隐藏我的作品</strong><span>你的作品不会被删除，只是对外隐藏；随时可以重新公开。</span></div>
              <label class="switch"><input type="checkbox" data-hide-works ${me.hideWorks ? 'checked' : ''}><i></i></label>
            </div>
          </section>

          <section class="settings-section" id="privacy">
            <h3>防骚扰</h3>
            <p>你可以关闭私信，只接受自己愿意的交流；也可以拉黑具体的人。</p>
            <div class="switch-row" style="padding-top:0">
              <div><strong>允许接收私信</strong><span>关闭后，任何人都无法给你发新的私信。你仍然可以查看旧对话。</span></div>
              <label class="switch"><input type="checkbox" data-allow-messages ${me.allowMessages !== false ? 'checked' : ''}><i></i></label>
            </div>
            <div style="margin-top:22px">
              <h4 style="font-family:var(--font-display);font-size:16px;margin-bottom:8px">黑名单</h4>
              ${
                blocksData.blocks.length
                  ? `<div class="block-list">
                      ${blocksData.blocks
                        .map(
                          (block) => `
                            <div class="block-item">
                              ${avatarHtml(block.user, 'avatar--sm')}
                              <a href="#/u/${escapeHtml(block.user.id)}">${escapeHtml(block.user.nickname)}</a>
                              <button class="link-btn" type="button" data-unblock="${escapeHtml(block.user.id)}">解除拉黑</button>
                            </div>`,
                        )
                        .join('')}
                    </div>`
                  : '<p class="faint" style="font-size:11.5px">还没有拉黑任何人。在创作者页可以拉黑。</p>'
              }
            </div>
          </section>

          <section class="settings-section" id="password">
            <h3>修改密码</h3>
            <p>修改后，其他设备上的登录会退出，当前设备保持登录。</p>
            <form data-password-form class="settings-form" style="grid-template-columns:1fr">
              <div class="field">
                <label for="set-current">当前密码</label>
                <div class="password-wrap">
                  <input class="input" id="set-current" name="current" type="password" autocomplete="current-password" required>
                  <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                </div>
              </div>
              <div class="field-row">
                <div class="field">
                  <label for="set-next">新密码</label>
                  <div class="password-wrap">
                    <input class="input" id="set-next" name="next" type="password" autocomplete="new-password" placeholder="至少 8 位，含字母和数字" required>
                    <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                  </div>
                </div>
                <div class="field">
                  <label for="set-next2">确认新密码</label>
                  <div class="password-wrap">
                    <input class="input" id="set-next2" name="next2" type="password" autocomplete="new-password" required>
                    <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                  </div>
                </div>
              </div>
              <div class="form-actions">
                <button class="btn btn--cinnabar" type="submit">更新密码</button>
              </div>
              <div class="form-error" hidden></div>
            </form>
          </section>

          <section class="settings-section" id="account">
            <h3>账号信息</h3>
            <p>关于这个账号在初屿上的状态。</p>
            <div class="audit-list">
              <div class="audit-item" style="grid-template-columns:130px 1fr"><time>账号（登录用）</time><span>@${escapeHtml(me.username || '')} <span class="faint">· 注册后不可更改</span></span></div>
              <div class="audit-item" style="grid-template-columns:130px 1fr"><time>昵称（展示名）</time><span>${escapeHtml(me.nickname)}</span></div>
              <div class="audit-item" style="grid-template-columns:130px 1fr"><time>身份</time><span>${escapeHtml(me.role === 'admin' ? '屿主' : me.role === 'moderator' ? '审核员' : me.role === 'member' ? '正式岛民' : '预备岛民')}</span></div>
              <div class="audit-item" style="grid-template-columns:130px 1fr"><time>注册时间</time><span>${formatDate(me.createdAt, true)}</span></div>
              <div class="audit-item" style="grid-template-columns:130px 1fr"><time>正式登岛</time><span>${me.formalAt ? formatDate(me.formalAt, true) : '还在七日淬炼中'}</span></div>
              <div class="audit-item" style="grid-template-columns:130px 1fr"><time>最近登录</time><span>${me.lastLoginAt ? formatDate(me.lastLoginAt, true) : '—'}</span></div>
            </div>
            ${
              me.role === 'moderator'
                ? `<div class="rules-mini" style="margin-top:20px"><h4>${icon('clock')}审核员闲置规则</h4><ul><li>超过 ${constants.moderatorInactiveDays || 30} 天没有登录，审核员资格会自动失效。</li><li>资格失效后降为正式岛民，作品与记录保留，满足条件可再次申请。</li></ul></div>`
                : ''
            }
            ${
              me.role === 'pending'
                ? `<div class="rules-mini" style="margin-top:20px"><h4>${icon('palette')}七日淬炼</h4><ul><li>今天是你打卡的第 ${meData.summary ? Math.min(meData.summary.streak + (meData.summary.checkedToday ? 0 : 1), constants.checkinDays || 7) : 1} 天。</li><li>打卡可以间断，不需要连续；已通过的天数会保留。被驳回当天可以重新提交。</li></ul><div style="margin-top:12px"><a class="btn btn--ghost btn--small" href="#/studio">回到创作中心</a></div></div>`
                : ''
            }
          </section>
        </div>
      </div>
    </div>`;

  bindPasswordToggles(root);

  root.querySelectorAll('[data-scroll]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = document.getElementById(button.dataset.scroll);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      root.querySelectorAll('[data-scroll]').forEach((item) => item.classList.remove('is-active'));
      button.classList.add('is-active');
    });
  });

  const profileForm = root.querySelector('[data-profile-form]');
  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormError(profileForm, '');
    const nickname = profileForm.nickname.value.trim();
    const bio = profileForm.bio.value.trim();
    if (nickname.length < 2 || nickname.length > 16) return showFormError(profileForm, '昵称需要 2–16 个字符。');
    const button = profileForm.querySelector('button[type="submit"]');
    setBusy(button, true, '保存中…');
    try {
      const data = await api('/api/auth/profile', { method: 'PATCH', body: { nickname, bio } });
      if (state.me) {
        state.me.nickname = data.user.nickname;
        state.me.bio = data.user.bio;
      }
      window.Huiyu?.refreshShell?.();
      toast(data.message || '资料已保存。', 'success');
      await renderSettings(root);
    } catch (error) {
      showFormError(profileForm, error.message);
      setBusy(button, false);
    }
  });

  const avatarInput = root.querySelector('[data-avatar-input]');
  const avatarChange = root.querySelector('[data-avatar-change]');
  if (avatarChange && avatarInput) {
    avatarChange.addEventListener('click', () => avatarInput.click());
    avatarInput.addEventListener('change', async () => {
      const file = avatarInput.files && avatarInput.files[0];
      if (!file) return;
      avatarChange.disabled = true;
      avatarChange.textContent = '处理中…';
      try {
        const image = await fileToDataUrl(file);
        const data = await api('/api/auth/avatar', { method: 'POST', body: { image } });
        if (state.me) state.me.avatar = data.user.avatar;
        window.Huiyu?.refreshShell?.();
        toast('头像已更新。', 'success');
        await renderSettings(root);
      } catch (error) {
        toast(error.message, 'error');
        avatarChange.disabled = false;
        avatarChange.textContent = '更换头像';
      }
      avatarInput.value = '';
    });
  }
  const avatarRemove = root.querySelector('[data-avatar-remove]');
  if (avatarRemove) {
    avatarRemove.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: '移除头像？', message: '将恢复为默认的文字头像。', confirmText: '移除' });
      if (!ok) return;
      try {
        await api('/api/auth/avatar', { method: 'DELETE' });
        if (state.me) state.me.avatar = '';
        window.Huiyu?.refreshShell?.();
        await renderSettings(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  const hideWorks = root.querySelector('[data-hide-works]');
  if (hideWorks) {
    hideWorks.addEventListener('change', async () => {
      try {
        const data = await api('/api/auth/preferences', {
          method: 'PATCH',
          body: { hideWorks: hideWorks.checked },
        });
        if (state.me) state.me.hideWorks = data.user.hideWorks;
        toast(
          hideWorks.checked
            ? '已隐藏你的作品，其他人不会再看到它们。'
            : '作品已重新公开。',
          'success',
        );
      } catch (error) {
        hideWorks.checked = !hideWorks.checked;
        toast(error.message, 'error');
      }
    });
  }

  const allowMessages = root.querySelector('[data-allow-messages]');
  if (allowMessages) {
    allowMessages.addEventListener('change', async () => {
      try {
        const data = await api('/api/auth/preferences', {
          method: 'PATCH',
          body: { allowMessages: allowMessages.checked },
        });
        if (state.me) state.me.allowMessages = data.user.allowMessages;
        toast(allowMessages.checked ? '已开启私信。' : '已关闭私信，其他人无法给你发新消息。', 'success');
      } catch (error) {
        allowMessages.checked = !allowMessages.checked;
        toast(error.message, 'error');
      }
    });
  }

  root.querySelectorAll('[data-unblock]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api(`/api/blocks/${encodeURIComponent(button.dataset.unblock)}`, { method: 'POST' });
        toast('已解除拉黑。', 'success');
        await renderSettings(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const passwordForm = root.querySelector('[data-password-form]');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormError(passwordForm, '');
    const current = passwordForm.current.value;
    const next = passwordForm.next.value;
    const next2 = passwordForm.next2.value;
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(next)) {
      return showFormError(passwordForm, '新密码至少 8 位，并同时包含字母和数字。');
    }
    if (next !== next2) return showFormError(passwordForm, '两次输入的新密码不一致。');
    const button = passwordForm.querySelector('button[type="submit"]');
    setBusy(button, true, '更新中…');
    try {
      const data = await api('/api/auth/password', { method: 'POST', body: { current, next } });
      toast(data.message || '密码已更新。', 'success');
      passwordForm.reset();
      setBusy(button, false);
    } catch (error) {
      showFormError(passwordForm, error.message);
      setBusy(button, false);
    }
  });
}
