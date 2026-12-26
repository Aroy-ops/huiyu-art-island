import { api } from '../api.js';
import { state, setMe, navigate, refreshMe } from '../store.js';
import { icon, escapeHtml, setBusy, showFormError, toast, bindPasswordToggles } from '../ui.js';

function authVisual() {
  return `
    <div class="auth-visual">
      <div class="auth-quote">
        <img class="auth-mark" src="/logo.svg" alt="初屿" width="54" height="54">
        <blockquote>画到第七天，<br>海会自己让路。</blockquote>
        <p>七日淬炼 · HUIYU ART ISLAND</p>
      </div>
    </div>`;
}

function safeNext(value) {
  const next = String(value || '');
  if (next.startsWith('/') && !next.startsWith('//')) return next;
  return '';
}

const USERNAME_RE = /^[\p{L}\p{N}_]{3,20}$/u;

export async function renderLogin(root, query) {
  if (state.me) {
    navigate(safeNext(query.get('next')) || '/studio', { replace: true });
    return;
  }
  const next = safeNext(query.get('next'));
  root.innerHTML = `
    <div class="auth-page">
      ${authVisual()}
      <div class="auth-panel">
        <div class="auth-card">
          <span class="eyebrow">Welcome back</span>
          <h1>回到屿上</h1>
          <p class="auth-sub">用不可更改的账号和密码登录。昵称只是展示名，不能用来登录。</p>
          <form class="auth-form" data-login-form novalidate>
            <div class="field">
              <label for="login-username">账号</label>
              <input class="input" id="login-username" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="注册时的唯一账号" maxlength="64" required>
            </div>
            <div class="field">
              <label for="login-password">密码</label>
              <div class="password-wrap">
                <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="输入密码" required>
                <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
              </div>
            </div>
            <button class="btn btn--cinnabar btn--large btn--block" type="submit">登录</button>
            <div class="form-error" hidden></div>
          </form>
          <p class="auth-switch">还没有账号？<a href="#/register${next ? `?next=${encodeURIComponent(next)}` : ''}">申请登岛</a></p>
          <p class="auth-switch"><a href="#/forgot-password">忘记密码？用账号和昵称找回</a></p>
          <div class="auth-rule">
            <h4>上岛之前</h4>
            <ol>
              <li>账号是唯一登录名，注册后不可更改；昵称是展示名，可以修改。</li>
              <li>累计通过 7 天绘画记录，由审核团队逐幅查看（可以间断，不需要连续）。</li>
              <li>通过第 1 天审核打卡后，可以看作品和发布作品；全部通过并转正后，可以申请加入审核团队。</li>
            </ol>
          </div>
        </div>
      </div>
    </div>`;

  bindPasswordToggles(root);
  const form = root.querySelector('[data-login-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormError(form, '');
    const username = form.username.value.trim().normalize('NFKC').toLowerCase();
    const password = form.password.value;
    if (!username) {
      showFormError(form, '请输入账号。');
      form.username.focus();
      return;
    }
    if (!password) {
      showFormError(form, '请输入密码。');
      form.password.focus();
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '正在登录…');
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: { username, password } });
      setMe(data);
      if (window.Huiyu && window.Huiyu.refreshShell) window.Huiyu.refreshShell();
      window.Huiyu?.startOwnerReviewAlerts?.();
      toast(`欢迎回来，${data.user.nickname}。`, 'success');
      navigate(next || (data.user.role === 'pending' ? '/studio' : '/'), { replace: true });
    } catch (error) {
      showFormError(form, error.message);
      setBusy(button, false);
      if (error.code === 'banned') toast(error.message, 'error');
    }
  });
}

export async function renderForgotPassword(root, query) {
  const token = String(query.get('token') || '').trim();
  if (token) {
    root.innerHTML = `
      <div class="auth-page">
        ${authVisual()}
        <div class="auth-panel">
          <div class="auth-card">
            <span class="eyebrow">Reset password</span>
            <h1>设置新密码</h1>
            <p class="auth-sub">账号和昵称已验证。请设置新密码，作品、打卡、评论等所有数据都会保留。</p>
            <form class="auth-form" data-forgot-reset-form novalidate>
              <div class="field">
                <label for="forgot-password">新密码</label>
                <div class="password-wrap">
                  <input class="input" id="forgot-password" name="password" type="password" autocomplete="new-password" placeholder="至少 8 位，同时包含字母和数字" required>
                  <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                </div>
              </div>
              <div class="field">
                <label for="forgot-password2">确认新密码</label>
                <div class="password-wrap">
                  <input class="input" id="forgot-password2" name="password2" type="password" autocomplete="new-password" placeholder="再输入一次新密码" required>
                  <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                </div>
              </div>
              <button class="btn btn--cinnabar btn--large btn--block" type="submit">重置密码</button>
              <div class="form-error" hidden></div>
            </form>
            <p class="auth-switch"><a href="#/forgot-password">重新验证账号和昵称</a></p>
          </div>
        </div>
      </div>`;
    bindPasswordToggles(root);
    const form = root.querySelector('[data-forgot-reset-form]');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      showFormError(form, '');
      const password = form.password.value;
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(password)) {
        showFormError(form, '密码至少 8 位，并同时包含字母和数字。');
        return;
      }
      if (password !== form.password2.value) {
        showFormError(form, '两次输入的密码不一致。');
        return;
      }
      const button = form.querySelector('button[type="submit"]');
      setBusy(button, true, '正在重置…');
      try {
        const data = await api('/api/auth/forgot-password/reset', { method: 'POST', body: { token, password } });
        setMe(data);
        window.Huiyu?.refreshShell?.();
        toast('密码已重置，已经为你登录。', 'success');
        navigate('/studio', { replace: true });
      } catch (error) {
        showFormError(form, error.message);
        setBusy(button, false);
      }
    });
    return;
  }
  root.innerHTML = `
    <div class="auth-page">
      ${authVisual()}
      <div class="auth-panel">
        <div class="auth-card">
          <span class="eyebrow">Forgot password</span>
          <h1>验证账号</h1>
          <p class="auth-sub">输入注册时的账号和当前昵称，两项都匹配后才能重置密码。</p>
          <form class="auth-form" data-forgot-verify-form novalidate>
            <div class="field">
              <label for="forgot-username">账号</label>
              <input class="input" id="forgot-username" name="username" type="text" autocomplete="username" placeholder="注册时的唯一账号" maxlength="64" required>
            </div>
            <div class="field">
              <label for="forgot-nickname">昵称</label>
              <input class="input" id="forgot-nickname" name="nickname" type="text" autocomplete="nickname" placeholder="账号当前显示的昵称" maxlength="32" required>
            </div>
            <button class="btn btn--cinnabar btn--large btn--block" type="submit">验证并继续</button>
            <div class="form-error" hidden></div>
          </form>
          <p class="auth-switch"><a href="#/login">返回登录</a></p>
          <div class="auth-rule">
            <h4>温馨提示</h4>
            <ol>
              <li>账号和昵称都必须匹配同一个用户。</li>
              <li>屿主账号不能通过忘记密码重置，请登录后在账号设置中修改。</li>
              <li>验证成功后，设置新密码即可完成找回。</li>
              <li>重置密码不会清除作品、打卡、评论、私信等数据。</li>
            </ol>
          </div>
        </div>
      </div>
    </div>`;
  const form = root.querySelector('[data-forgot-verify-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormError(form, '');
    const username = form.username.value.trim();
    const nickname = form.nickname.value.trim();
    if (!username || !nickname) {
      showFormError(form, '请填写账号和昵称。');
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '正在验证…');
    try {
      const result = await api('/api/auth/forgot-password/verify', {
        method: 'POST',
        body: { username, nickname },
      });
      toast('验证成功，请设置新密码。', 'success');
      navigate(`/forgot-password?token=${encodeURIComponent(result.resetToken)}`, { replace: true });
    } catch (error) {
      showFormError(form, error.message);
      setBusy(button, false);
    }
  });
}

export async function renderRegister(root, query) {
  if (state.me) {
    navigate('/studio', { replace: true });
    return;
  }
  const next = safeNext(query.get('next'));

  root.innerHTML = `
    <div class="auth-page">
      ${authVisual()}
      <div class="auth-panel">
        <div class="auth-card">
          <span class="eyebrow">Ten days, then the island</span>
          <h1>申请登岛</h1>
          <p class="auth-sub">这不是一次普通的注册。先累计画七天，让审核团队看见你的笔迹，再决定要不要留下。打卡可以间断。</p>
          <form class="auth-form" data-register-form novalidate>
            <div class="field">
              <label for="reg-username">账号（登录用）<span class="req">*</span></label>
              <input class="input" id="reg-username" name="username" type="text" autocomplete="username" placeholder="3–20 位文字、字母、数字或下划线" maxlength="20" required>
              <span class="field-hint">账号只用于登录，注册后不可更改，也不能与任何昵称相同。</span>
            </div>
            <div class="field">
              <label for="reg-nickname">昵称（展示用）<span class="req">*</span></label>
              <input class="input" id="reg-nickname" name="nickname" type="text" autocomplete="nickname" placeholder="2–16 字，唯一，不能与账号相同" maxlength="16" required>
              <span class="field-hint">昵称会显示在作品和评论里；可以修改，但同样必须唯一。</span>
            </div>
            <div class="field-row">
              <div class="field">
                <label for="reg-password">设置密码<span class="req">*</span></label>
                <div class="password-wrap">
                  <input class="input" id="reg-password" name="password" type="password" autocomplete="new-password" placeholder="至少 8 位，含字母和数字" required>
                  <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                </div>
              </div>
              <div class="field">
                <label for="reg-password2">确认密码<span class="req">*</span></label>
                <div class="password-wrap">
                  <input class="input" id="reg-password2" name="password2" type="password" autocomplete="new-password" placeholder="再输入一次" required>
                  <button class="password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">${icon('eye')}</button>
                </div>
              </div>
            </div>
            <label class="checkbox">
              <input type="checkbox" name="agree" required>
            <span>我愿意遵守初屿的社区规则，尊重每一幅画与每一位创作者；也理解七日打卡可以间断，已通过的天数会保留。</span>
            </label>
            <button class="btn btn--cinnabar btn--large btn--block" type="submit">开始七日淬炼</button>
            <div class="form-error" hidden></div>
          </form>
          <p class="auth-switch">已经有账号？<a href="#/login${next ? `?next=${encodeURIComponent(next)}` : ''}">直接登录</a></p>
          <div class="auth-rule">
            <h4>七日淬炼</h4>
            <ol>
              <li>每天上传 1 幅绘画记录，累计通过 7 天即可；可以间断，不需要连续。</li>
              <li>每一幅单独审核；被驳回的当天可以重新提交。</li>
              <li>7 幅全部通过后，转正申请进入审核台，通过即正式登岛。</li>
            </ol>
          </div>
        </div>
      </div>
    </div>`;

  bindPasswordToggles(root);
  const form = root.querySelector('[data-register-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFormError(form, '');
    const username = form.username.value.trim().toLowerCase();
    const nickname = form.nickname.value.trim();
    const password = form.password.value;
    const password2 = form.password2.value;
    if (!USERNAME_RE.test(username)) {
      return showFormError(form, '账号需为 3–20 位文字、字母、数字或下划线。');
    }
    if (nickname.length < 2 || nickname.length > 16) {
      return showFormError(form, '请填写 2–16 个字符的昵称。');
    }
    if (nickname.toLowerCase() === username) {
      return showFormError(form, '昵称不能与账号相同，请换一个展示名。');
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(password)) {
      return showFormError(form, '密码至少 8 位，并同时包含字母和数字。');
    }
    if (password !== password2) return showFormError(form, '两次输入的密码不一致。');
    if (!form.agree.checked) return showFormError(form, '请先阅读并同意社区规则。');
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, '正在铺纸…');
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: { username, nickname, password },
      });
      setMe(data);
      if (window.Huiyu && window.Huiyu.refreshShell) window.Huiyu.refreshShell();
      window.Huiyu?.startOwnerReviewAlerts?.();
      toast('已登岛。今天开始，画下第一笔。', 'success');
      navigate(next || '/studio', { replace: true });
    } catch (error) {
      showFormError(form, error.message);
      setBusy(button, false);
    }
  });
}
