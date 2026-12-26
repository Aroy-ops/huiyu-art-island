import { api } from '../api.js';
import { loadCharacterLines, mountCharacter } from '../characters.js';
import { state, navigate, refreshMe, hasRole, hasAnyRole } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  roleBadge,
  roleBadges,
  roleLabel,
  statusChip,
  formatDate,
  relativeTime,
  toast,
  setBusy,
  showFormError,
  dropzoneMarkup,
  initDropzone,
  getDropzoneValue,
  fileToRawDataUrl,
  fileToDataUrl,
  videoFileToCoverDataUrl,
  lightbox,
  loadingBlock,
  emptyBlock,
  promptDialog,
} from '../ui.js';

function stampsHtml(summary) {
  const run = summary.run || [];
  const items = [];
  for (let index = 0; index < summary.daysRequired; index += 1) {
    const checkin = run[index];
    const status = checkin ? checkin.status : 'empty';
    const isToday = checkin && checkin.dayKey === summary.today;
    const label = { approved: '通过', pending: '待审', rejected: '驳回', empty: '待画' }[status];
    items.push(`
      <div class="stamp ${status !== 'empty' ? `stamp--${status}` : ''} ${isToday ? 'stamp--today' : ''}" title="第 ${index + 1} 天 · ${label}">
        <b>${index + 1}</b>
        <small>${label}</small>
      </div>`);
  }
  return items.join('');
}

function todayPanel(summary) {
  let title = '今天还没有留下画';
  let text = '从一幅小稿开始也可以。打卡看的是持续，不是完成度。';
  let action = `<button class="btn btn--cinnabar btn--small" type="button" data-scroll-checkin>去打卡</button>`;
  if (summary.todayStatus === 'pending') {
    title = '今天的画已经交上去了';
    text = '正在等审核团队查看。审核通过后，这一天会被盖上朱印。';
    action = '';
  } else if (summary.todayStatus === 'approved') {
    title = '今天的画通过了';
    text = '这一笔已经留在屿上。明天再来，继续累计你的七天。';
    action = '';
  } else if (summary.todayStatus === 'rejected') {
    title = '今天的画被驳回了';
    text = summary.todayCheckin && summary.todayCheckin.reviewNote
      ? `原因：${summary.todayCheckin.reviewNote}。今天还可以重新提交一次。`
      : '今天还可以重新提交一次，别让今天的进度停在这里。';
    action = `<button class="btn btn--cinnabar btn--small" type="button" data-scroll-checkin>重新提交</button>`;
  } else if (!summary.canCheckin) {
    action = '';
  }
  return `
    <div class="today-panel">
      <span class="today-panel__icon">${icon(summary.todayStatus === 'approved' ? 'check' : summary.todayStatus === 'rejected' ? 'alert' : 'palette')}</span>
      <div class="today-panel__text"><strong>${title}</strong><span>${escapeHtml(text)}</span></div>
      ${action}
    </div>`;
}

function applicationCard(application) {
  if (!application) return '';
  if (application.status === 'pending') {
    return `
      <div class="status-banner status-banner--pending">
        <div>${icon('clock')}</div>
        <div>
          <strong>转正申请正在审核中</strong>
          <span class="muted">七日记录已经全部通过。审核团队会再看一遍你的七幅画，决定是否让你正式登岛。</span>
        </div>
      </div>`;
  }
  if (application.status === 'rejected') {
    return `
      <div class="status-banner status-banner--rejected">
        <div>${icon('alert')}</div>
        <div style="flex:1">
          <strong>转正申请被驳回</strong>
          <span class="muted">${escapeHtml(application.reviewNote || '审核团队没有留下具体意见。')}</span>
          <div style="margin-top:10px"><button class="btn btn--ghost btn--small" type="button" data-reapply-formal>重新提交转正申请</button></div>
        </div>
      </div>`;
  }
  return '';
}

function historyHtml(checkins) {
  if (!checkins.length) {
    return emptyBlock('还没有打卡记录', '第一天的画，会成为这条时间线的起点。');
  }
  return `
    <div class="history-list">
      ${[...checkins]
        .reverse()
        .map(
          (item) => `
            <div class="history-item">
              <div class="history-thumbs">
                <div class="history-thumb" data-lightbox="${escapeHtml(item.image)}" data-lightbox-alt="第 ${item.seq} 天">
                  <img src="${escapeHtml(item.thumb || item.image)}" alt="第 ${item.seq} 天打卡" loading="lazy" decoding="async">
                </div>
                ${
                  item.processImage
                    ? `<div class="history-thumb history-thumb--process" data-lightbox="${escapeHtml(item.processImage)}" data-lightbox-alt="第 ${item.seq} 天过程图"><img src="${escapeHtml(item.processThumb || item.processImage)}" alt="过程图" loading="lazy" decoding="async"><span>过程</span></div>`
                    : ''
                }
                ${item.processVideo ? `<div class="history-thumb history-thumb--process-video"><video src="${escapeHtml(item.processVideo)}" controls playsinline preload="metadata"></video><span>过程视频</span></div>` : ''}
              </div>
              <div class="history-main">
                <div class="history-top">
                  <span class="history-day">第 ${item.seq} 天</span>
                  ${statusChip(item.status)}
                  ${item.medium === 'digital' ? '<span class="medium-tag">板绘</span>' : item.medium === 'hand' ? '<span class="medium-tag">手绘</span>' : ''}
                  <span class="faint" style="font-size:10.5px">${formatDate(item.dayKey)}</span>
                </div>
                ${item.note ? `<p class="history-note">${escapeHtml(item.note)}</p>` : '<p class="history-note faint">没有留下随记。</p>'}
                ${
                  item.status === 'rejected' && item.reviewNote
                    ? `<p class="history-review">驳回原因：<b>${escapeHtml(item.reviewNote)}</b></p>`
                    : item.reviewerName
                      ? `<p class="history-review">${item.status === 'approved' ? '通过' : '审核'}：${escapeHtml(item.reviewerName)} · ${formatDate(item.reviewedAt, true)}</p>`
                      : ''
                }
              </div>
            </div>`,
        )
        .join('')}
    </div>`;
}

function accountCard(me, extra = '') {
  return `
    <div class="card">
      <div class="card-head"><h3>我的岛民证</h3><a class="link-btn" href="#/settings">设置</a></div>
      <div class="card-body">
        <div class="application-profile" style="margin-top:0">
          ${avatarHtml(me, 'avatar--lg')}
          <div>
            <div class="name">${escapeHtml(me.nickname)}</div>
            <div class="meta">${roleBadges(me)}${me.username ? ` · ${escapeHtml(me.username)}` : ''}</div>
            <div class="meta">${formatDate(me.createdAt)} 上岛</div>
          </div>
        </div>
        ${extra}
      </div>
    </div>`;
}

function rulesMini() {
  return `
    <div class="rules-mini">
      <h4>${icon('book')}七日淬炼</h4>
      <ul>
        <li>每天只能提交 1 次，以站点时区的自然日为准。</li>
            <li>打卡可以间断，不需要连续；已通过的天数会保留。</li>
        <li>被驳回不算通过，但当天可以重新提交。</li>
        <li>七幅全部通过后，转正申请自动进入审核台。</li>
      </ul>
    </div>`;
}

function unlockRoadmap(info) {
  if (!info) return '';
  const steps = [
    { days: 1, label: '看作品 / 排行 / 发布作品', done: info.canView && info.canPublish },
    { days: 2, label: '点赞评论 / 上传馈赠 / 私信', done: info.canLike && info.canComment && info.canMessage },
    { days: 4, label: '教学 / 活动 / 标签 / 动态 / 人物', done: info.canCommunity },
    { days: 7, label: '全部板块', done: info.canFull },
  ];
  return `
    <div class="unlock-roadmap">
      <div class="unlock-roadmap__head">
        <strong>登岛解锁进度</strong>
        <span>已通过 ${info.approved} 天</span>
      </div>
      <div class="unlock-roadmap__steps">
        ${steps
          .map(
            (step) => `<div class="unlock-roadmap__step ${step.done ? 'is-done' : ''}">
              <span>${step.days} 天</span><b>${step.label}</b><i>${step.done ? '已解锁' : '未解锁'}</i>
            </div>`,
          )
          .join('')}
      </div>
      ${!info.canView ? '<p>聊天大厅登录即可进入，馈赠和愿望池也可以直接查看，并可以许愿、送恩赐和参与抽选。再完成 1 天审核通过的打卡，解锁看作品、排行榜和发布作品。</p>' : !info.canPublish || !info.canLike || !info.canComment || !info.canMessage ? '<p>已解锁看作品、排行榜和发布作品；再完成 1 天，解锁点赞评论、上传馈赠和私信。</p>' : !info.canCommunity ? '<p>已可发布作品、点赞评论和私信；再完成 2 天，解锁教学、活动、标签、动态、人物。</p>' : !info.canFull ? '<p>已可进入第四天板块；再坚持几天，解锁全部板块。</p>' : '<p>所有功能已解锁。</p>'}
    </div>`;
}

function pendingView(me, summary, checkins, postsData) {
  const streak = Math.min(summary.streak, summary.daysRequired);
  const formDay = summary.checkedToday ? streak : Math.min(summary.streak + 1, summary.daysRequired);
  const percent = Math.min(100, Math.round((summary.streak / summary.daysRequired) * 100));
  return `
    <div class="dash-grid">
      <div class="stack">
        <section class="card progress-card card-pad">
          <div class="progress-card__head">
            <div>
              <span class="eyebrow">Ten-day ritual</span>
              <h2>七日淬炼</h2>
              <p class="muted" style="font-size:12px;margin-top:4px">累计七天通过审核的绘画记录，由审核团队逐幅查看；可以间断打卡。</p>
            </div>
            <div class="progress-number">${streak}<small> / ${summary.daysRequired} 天</small></div>
          </div>
          <div class="progress-track"><span style="width:${percent}%"></span></div>
          <div class="stamps">${stampsHtml(summary)}</div>
          ${todayPanel(summary)}
        </section>

        <section class="card guard-character-card">
          <div class="guard-scene" data-character="guard" data-total="${summary.total}">
            <img src="/guard.webp?v=4" alt="守卫" loading="lazy" decoding="async">
          </div>
          <div class="guard-character-copy">
            <span class="eyebrow">The gatekeeper</span>
            <h3>守卫</h3>
          </div>
        </section>

        ${unlockRoadmap(state.onboarding)}

        ${state.onboarding && state.onboarding.canPublish ? postFormHtml(me) : ''}

        ${applicationCard(summary.formalApplication)}

        ${
          summary.canCheckin
            ? `<section class="card" id="checkin-form">
                <div class="card-head">
                  <div><h3>第 ${formDay} 天 · 今日打卡</h3><p>只交今天画的，不补交昨天。</p></div>
                  <span class="role-badge role-badge--pending">${summary.todayStatus === 'rejected' ? '重新提交' : '待提交'}</span>
                </div>
                <div class="card-body">
                  <form data-checkin-form novalidate>
                    <div class="checkin-form">
                      <div class="checkin-media">
                        <div class="medium-field">
                          <span class="field-label">今天用什么画的</span>
                          <div class="segmented" data-medium-switch>
                            <label><input type="radio" name="medium" value="hand" checked><span>手绘</span></label>
                            <label><input type="radio" name="medium" value="digital"><span>板绘</span></label>
                          </div>
                          <p class="field-hint" data-medium-hint>上传今天的成图即可。</p>
                        </div>
                        ${dropzoneMarkup({ label: '上传今天的绘画记录', hint: '手绘拍纸；板绘导出成图，最长边 1800px' })}
                        <div class="checkin-process">
                          <span class="field-label">绘画过程 <span class="faint">（选填）</span></span>
                          <p class="field-hint">可以传一张过程图，也可以传一小段绘画过程视频。</p>
                          ${dropzoneMarkup({ label: '上传绘画过程图（选填）', hint: '过程图或软件截图（选填）' })}
                          <label class="upload-plus checkin-process-video" title="上传绘画过程视频">
                            <span class="upload-plus__icon">${icon('upload')}</span>
                            <input type="file" name="processVideo" accept="video/mp4,video/webm">
                            <span class="upload-plus__name">添加过程视频</span>
                          </label>
                          <p class="field-hint">过程视频支持 MP4 / WebM，最大 50MB；也可以不传。</p>
                        </div>
                      </div>
                      <div class="checkin-aside">
                        <div class="field">
                          <label for="checkin-note">今天画了什么 <span class="faint">（选填）</span></label>
                          <textarea class="textarea" id="checkin-note" name="note" maxlength="500" placeholder="今天的练习、卡住的地方、想记住的一笔…"></textarea>
                        </div>
                        ${
                          summary.todayStatus === 'rejected' && summary.todayCheckin && summary.todayCheckin.reviewNote
                            ? `<div class="status-banner status-banner--rejected" style="margin:0"><div>${icon('alert')}</div><div><strong>上次的驳回意见</strong><span class="muted">${escapeHtml(summary.todayCheckin.reviewNote)}</span></div></div>`
                            : ''
                        }
                        <div class="rules-mini">
                          <h4>${icon('clock')}提交之后</h4>
                          <ul>
                            <li>手绘拍纸，板绘导出成图，上传今天的成图即可。</li>
                            <li>审核通过后，这一天才算真正完成。</li>
                            <li>审核通常不会太久；通过或驳回都会有通知。</li>
                            <li>驳回后当天可重新提交一次。</li>
                          </ul>
                        </div>
                        <div class="form-actions">
                          <button class="btn btn--cinnabar" type="submit">提交今日打卡</button>
                          <span class="faint" style="font-size:11px">图片必须上传</span>
                        </div>
                      </div>
                    </div>
                    <div class="form-error" hidden></div>
                  </form>
                </div>
              </section>`
            : ''
        }

        <section class="card">
          <div class="card-head">
              <div><h3>打卡记录</h3><p>共 ${checkins.length} 幅，通过审核的记录会在这里累积。</p></div>
          </div>
          <div class="card-body">${historyHtml(checkins)}</div>
        </section>
      </div>
      <aside class="stack">
        ${accountCard(me)}
        ${rulesMini()}
        <div class="rules-mini">
          <h4>${icon('shield')}关于审核</h4>
          <ul>
            <li>审核团队由满足条件的岛民组成，屿主保留最终决定。</li>
            <li>普通岛民的作品和所有打卡都需要审核；屿主和宰相发布的作品、修改的馈赠免审直接公开。</li>
            <li>短时间多 IP 变动会触发账号封禁。</li>
          </ul>
        </div>
      </aside>
    </div>`;
}

function memberWorks(posts, { manage = true } = {}) {
  if (!posts.length) {
    return emptyBlock('还没有作品', '你的第一幅作品，会出现在这里，也会出现在画廊。');
  }
  return `
    <div class="works-grid">
      ${posts
        .map(
          (post) => `
            <article class="work-tile">
              <a class="work-tile__media" href="${post.mediaType === 'video' ? '#/shorts/' : '#/work/'}${escapeHtml(post.id)}">
                <img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}" loading="lazy">
                ${manage ? `<span class="work-tile__status">${statusChip(post.status)}</span>` : ''}
              </a>
              <div class="work-tile__body">
                <a class="work-tile__title" href="${post.mediaType === 'video' ? '#/shorts/' : '#/work/'}${escapeHtml(post.id)}">${escapeHtml(post.title)}</a>
                <div class="work-tile__meta">
                  <span>${formatDate(post.createdAt)}</span>
                  ${manage ? `<button type="button" data-delete-post="${escapeHtml(post.id)}">删除</button>` : ''}
                </div>
                ${manage && post.status === 'rejected' && post.reviewNote ? `<p class="history-review" style="margin-top:4px">${escapeHtml(post.reviewNote)}</p>` : ''}
              </div>
            </article>`,
        )
        .join('')}
    </div>`;
}

function moderatorCard(me, eligibility) {
  if (!eligibility) return '';
  if (hasAnyRole(me, ['moderator', 'lord', 'admin'])) {
    return `
      <div class="apply-card">
        <span class="apply-card__icon">${icon('shield')}</span>
        <div class="apply-card__text">
          <h3>${hasRole(me, 'admin') ? '你是屿主' : hasRole(me, 'lord') ? '你是封臣' : '你在审核团队'}</h3>
          <p>${
            hasRole(me, 'admin')
              ? '审核台对所有作品、打卡与转正申请开放。'
              : hasRole(me, 'lord')
      ? '你可以审核内容、封禁违规账号、提名审核员（需宰相或屿主批准），但不能处置屿主和其他封臣。'
                : `审核台已为你开放。若超过 ${state.site ? state.site.constants.moderatorInactiveDays : 30} 天未登录，审核员资格会自动失效。`
          }</p>
        </div>
        <a class="btn btn--ghost btn--small" href="#/review">进入审核台</a>
      </div>`;
  }
  if (eligibility.pendingApplication) {
    return `
      <div class="apply-card">
        <span class="apply-card__icon">${icon('clock')}</span>
        <div class="apply-card__text">
          <h3>审核员申请正在审核</h3>
          <p>屿主会查看你的作品与发布记录，通过后会收到通知。</p>
        </div>
      </div>`;
  }
  const remaining = Math.max(0, eligibility.required - eligibility.distinctDays);
  return `
    <div class="card card-pad">
      <div style="display:flex;align-items:center;gap:12px">
        <span class="apply-card__icon" style="width:42px;height:42px">${icon('shield')}</span>
        <div style="flex:1">
          <h3 style="font-size:18px">加入审核团队</h3>
          <p class="muted" style="font-size:11.5px;margin-top:3px">在不同的 ${eligibility.required} 天发布作品后，可以申请成为审核员。</p>
        </div>
      </div>
      <div class="mini-track" style="max-width:none"><span style="width:${Math.min(100, (eligibility.distinctDays / eligibility.required) * 100)}%"></span></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:12px">
        <span class="faint" style="font-size:11px">${eligibility.distinctDays} / ${eligibility.required} 天${remaining ? ` · 还差 ${remaining} 天` : ' · 已满足条件'}</span>
        ${
          eligibility.eligible
            ? `<a class="btn btn--cinnabar btn--small" href="#/jobs">去岗位申请</a>`
            : `<button class="btn btn--ghost btn--small" type="button" disabled>还差 ${remaining} 天</button>`
        }
      </div>
    </div>`;
}

function postFormHtml(me) {
  return `<section class="card" id="post-form">
    <div class="card-head">
      <div><h3>发布新作品</h3></div>
      <span class="role-badge">${roleBadges(me)}</span>
    </div>
    <div class="card-body">
      <form data-post-form novalidate>
        <div class="field post-media-type">
          <span class="field-label">作品形式</span>
          <div class="segmented">
            <label><input type="radio" name="mediaType" value="image" checked><span>图片</span></label>
            <label><input type="radio" name="mediaType" value="video"><span>视频</span></label>
          </div>
        </div>
        <div class="field post-visibility-field">
          <label for="post-visibility">可见范围</label>
          <select class="select" id="post-visibility" name="visibility">
            <option value="public">公开 · 所有人可见</option>
            <option value="private">私密 · 仅自己可见</option>
            <option value="whitelist">部分人可见</option>
            <option value="blacklist">部分人不可见</option>
          </select>
          <div class="visibility-users" data-visibility-users hidden>
            <input class="input" type="search" placeholder="搜索要选择的人…" data-visibility-search>
            <div class="visibility-users__list" data-visibility-list></div>
          </div>
        </div>
        <div class="checkin-form">
          <div>
            <div class="post-video-upload" hidden>
              <span class="field-label">作品视频</span>
              <label class="upload-plus" title="上传视频"><span class="upload-plus__icon">${icon('plus')}</span><input type="file" name="video" accept="video/mp4,video/webm"><span class="upload-plus__name"></span></label>
              <p class="field-hint">支持 MP4 / WebM，最大 50MB。视频也可以像画作一样展示和下滑浏览。</p>
            </div>
            <div data-post-image-zone>
              <span class="field-label" data-post-image-label>作品图片（最多 9 张）</span>
              <div class="post-images-uploader">
                <label class="post-images-add" title="添加作品图片（最多 9 张）" aria-label="添加作品图片">${icon('plus')}<input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
                <div class="moment-draft-images post-images-preview" data-post-images-preview hidden></div>
              </div>
              <p class="field-hint" data-video-cover-hint hidden>不添加封面时，默认取视频第 1 秒作为封面。</p>
            </div>
            <div class="painter-scene" data-character="painter">
              <img src="/painter.webp?v=4" alt="作品管理员" loading="lazy" decoding="async">
            </div>
          </div>
          <div class="checkin-aside">
            <div class="field">
              <label for="post-title">作品名 <span class="req">*</span></label>
              <input class="input" id="post-title" name="title" maxlength="60" placeholder="给这幅画起个名字" required>
            </div>
            <div class="field">
              <label for="post-description">作品说明 <span class="faint">（选填）</span></label>
              <textarea class="textarea" id="post-description" name="description" maxlength="3000" placeholder="关于这幅画，想说的都可以写在这里。"></textarea>
            </div>
            <div class="field">
              <label for="post-tags">标签 <span class="faint">（选填，用逗号分隔；新标签会自动建立）</span></label>
              <input class="input" id="post-tags" name="tags" maxlength="160" placeholder="例如：厚涂，海边，原创角色">
            </div>
            <label class="checkbox policy-check">
              <input type="checkbox" name="policyAgreed" required>
              <span>我确认：这不是 AI 融图或 AI 生图；作品为本人原创，或搬运已获得作者本人明确授权；我不会将站内画作截图外传。</span>
            </label>
            <div class="form-actions">
              <button class="btn btn--cinnabar" type="submit">${me.role === 'admin' || me.role === 'chancellor' ? '发布作品' : '提交审核'}</button>
            </div>
          </div>
        </div>
        <div class="form-error" hidden></div>
      </form>
    </div>
  </section>`;
}

function memberView(me, postsData, checkins, meData, favoritesData, eventsData) {
  const eligibility = meData.eligibility;
  const counts = postsData.counts || {};
  const approved = counts.approved || 0;
  const pending = counts.pending || 0;
  const favorites = (favoritesData && favoritesData.posts) || [];
  const myEvents = (eventsData && eventsData.events) || [];
  return `
    <div class="stat-strip" style="margin-bottom:22px">
      <div><b>${approved}</b><span>已公开作品</span></div>
      <div><b>${pending}</b><span>待审核作品</span></div>
      <div><b>${eligibility ? eligibility.distinctDays : 0}</b><span>发布作品的不同天</span></div>
      <div><b>${roleBadges(me)}</b><span>当前地位与职位</span></div>
    </div>
    ${
      me.hideWorks
        ? `<div class="status-banner" style="margin-bottom:18px"><div>${icon('eye-off')}</div><div><strong>你的作品当前已隐藏</strong><span class="muted">其他人无法在画廊、搜索、标签和你的主页看到它们。<a href="#/settings">去设置重新公开</a></span></div></div>`
        : ''
    }
    <div class="dash-grid">
      <div class="stack">
        ${state.onboarding && state.onboarding.canPublish ? postFormHtml(me) : ''}

        <section class="card" id="my-events">
          <div class="card-head">
            <div><h3>我的活动申请</h3><p>发起一个主题，让岛民一起画。</p></div>
            <a class="link-btn" href="#/events">活动页</a>
          </div>
          <div class="card-body">
            ${
              myEvents.length
                ? `<div class="event-application-list">
                    ${myEvents
                      .map(
                        (event) => `
                          <a class="event-application" href="#/events/${escapeHtml(event.id)}">
                            <div>
                              <strong>${escapeHtml(event.title)}</strong>
                              <span>${formatDate(event.startDate)} — ${formatDate(event.endDate)}</span>
                            </div>
                            ${statusChip(event.status)}
                          </a>`,
                      )
                      .join('')}
                  </div>`
                : emptyBlock('还没有申请过活动', '在活动页点「申请活动」，写下你想发起的主题。')
            }
          </div>
        </section>
      </div>
      <aside class="stack">
        ${accountCard(me)}
        ${moderatorCard(me, eligibility)}
        ${
          hasRole(me, 'moderator') || hasRole(me, 'admin')
            ? `<a class="rules-mini" href="#/review?tab=oversight" style="display:block;text-decoration:none"><h4>${icon('shield')}审核员监督</h4><ul><li>对不合格的审核员发起监督投票，超过 80% 同意后撤销身份。</li><li>屿主也可以直接撤销审核员。</li></ul></a>`
            : ''
        }
        ${
          hasAnyRole(me, ['moderator', 'lord', 'admin'])
            ? `<div class="rules-mini"><h4>${icon('shield')}审核提醒</h4><ul><li>作品、打卡与转正申请都在审核台处理。</li><li>不能审核自己的作品。</li><li>驳回时请写清楚原因。</li></ul></div>`
            : `<div class="rules-mini"><h4>${icon('palette')}发布守则</h4><ul><li>只发布自己的作品；转载、描图、AI 直出请勿提交。</li><li>同人请尊重原作与角色。</li><li>作品会经过审核，审核意见只对作者和审核团队可见。</li></ul></div>`
        }
      </aside>
    </div>`;
}

export async function renderStudio(root) {
  root.innerHTML = `<div class="page container">${loadingBlock('正在铺开你的画纸…')}</div>`;
  const meData = await refreshMe();
  if (!meData) {
    navigate('/login?next=%2Fstudio', { replace: true });
    return;
  }
  let checkinData;
  let postsData;
  let favoritesData;
  let eventsData;
  let characters;
  try {
    [checkinData, postsData, favoritesData, eventsData, characters] = await Promise.all([
      api('/api/checkins'),
      api('/api/my/posts'),
      api('/api/my/favorites'),
      api('/api/my/events'),
      loadCharacterLines(),
    ]);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('画纸没铺开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const me = meData.user;
  const summary = meData.summary;
  const checkins = checkinData.checkins || [];
  const approved = meData.onboarding ? meData.onboarding.approved : summary.approvedInRun;
  const showRitual =
    me.role !== 'admin' && !me.pardoned && Boolean(summary) && approved < summary.daysRequired;
  const ritualSummary = summary
    ? {
        ...summary,
        canCheckin: summary.canCheckin && approved < summary.daysRequired,
      }
    : null;

  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">${showRitual ? 'Ten-day ritual' : 'Your island studio'}</span>
          <h1>创作中心</h1>
          <p>${showRitual ? `你好，${escapeHtml(me.nickname)}。你已通过 ${approved} 天打卡，屿主以外的所有人都要完成 ${summary.daysRequired} 天。` : `你好，${escapeHtml(me.nickname)}。慢慢画，认真看。`}</p>
        </div>
        <div class="page-head__side">
          ${roleBadges(me)}
          <div style="margin-top:8px"><a class="link-btn" href="#/settings">账号设置</a></div>
        </div>
      </div>
      ${
        showRitual
          ? pendingView(me, ritualSummary, checkins, postsData)
          : memberView(me, postsData, checkins, meData, favoritesData, eventsData)
      }
    </div>`;

  const guardNode = root.querySelector('[data-character="guard"]');
  if (guardNode) {
    mountCharacter(guardNode, 'guard', characters, { total: ritualSummary ? ritualSummary.total : 0 });
    const guardCard = guardNode.closest('.guard-character-card');
    const guardBubble = guardNode.querySelector(':scope > .character-bubble');
    if (guardCard && guardBubble) {
      guardCard.prepend(guardBubble);
      guardBubble.classList.add('character-bubble--inline');
    }
    guardCard?.addEventListener('click', () => {
      guardNode.click();
    });
  }
  const painterNode = root.querySelector('[data-character="painter"]');
  if (painterNode) {
    mountCharacter(painterNode, 'painter', characters);
  }

  root.querySelectorAll('[data-lightbox]').forEach((node) => {
    node.addEventListener('click', () => lightbox(node.dataset.lightbox, node.dataset.lightboxAlt || ''));
  });

  const scrollButton = root.querySelector('[data-scroll-checkin]');
  if (scrollButton) {
    scrollButton.addEventListener('click', () => {
      const form = root.querySelector('#checkin-form');
      if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  if (showRitual) {
    root.querySelectorAll('[data-dropzone]').forEach((dropzone) => initDropzone(dropzone, { thumb: true, maxEdge: 1600, quality: 0.84 }));
    const form = root.querySelector('[data-checkin-form]');
    // 解锁发布作品后页面还会出现“发布作品”的图片区，必须只取打卡表单自己的两个图片区。
    const dropzones = form ? form.querySelectorAll('[data-dropzone]') : [];
    if (form) {
      const mediumHint = form.querySelector('[data-medium-hint]');
      const mediumSwitch = form.querySelector('[data-medium-switch]');
      const updateMediumHint = () => {
        const medium = form.querySelector('input[name="medium"]:checked').value;
        if (mediumHint) {
          mediumHint.textContent =
            medium === 'digital'
              ? '板绘上传成图即可。'
              : '手绘请直接拍纸，上传成图即可。';
        }
      };
      mediumSwitch.addEventListener('change', updateMediumHint);
      updateMediumHint();

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        showFormError(form, '');
        const medium = form.querySelector('input[name="medium"]:checked').value;
        const image = getDropzoneValue(dropzones[0]);
        const processImage = getDropzoneValue(dropzones[1]);
        const thumb = dropzones[0]?.dataset.thumb || '';
        const processThumb = dropzones[1]?.dataset.thumb || '';
        const processVideoFile = form.querySelector('input[name="processVideo"]')?.files?.[0] || null;
        if (!image) {
          showFormError(form, '请先上传今天的绘画记录。');
          return;
        }
        if (processVideoFile && processVideoFile.size > 50 * 1024 * 1024) {
          showFormError(form, '绘画过程视频不能超过 50MB。');
          return;
        }

        const button = form.querySelector('button[type="submit"]');
        setBusy(button, true, '正在提交…');
        try {
          const processVideo = processVideoFile ? await fileToRawDataUrl(processVideoFile) : '';
          const data = await api('/api/checkins', {
            method: 'POST',
            body: { image, thumb, processImage, processThumb, processVideo, medium, note: form.note.value.trim() },
          });
          toast(data.message || '打卡已提交。', 'success');
          window.Huiyu?.refreshShell?.();
          await renderStudio(root);
        } catch (error) {
          showFormError(form, error.message);
          setBusy(button, false);
        }
      });
    }
    const reapply = root.querySelector('[data-reapply-formal]');
    if (reapply) {
      reapply.addEventListener('click', async () => {
        setBusy(reapply, true);
        try {
          await api('/api/applications/formal/reapply', { method: 'POST' });
          toast('转正申请已重新提交。', 'success');
          await renderStudio(root);
        } catch (error) {
          toast(error.message, 'error');
          setBusy(reapply, false);
        }
      });
    }
  }

  const postForm = root.querySelector('[data-post-form]');
  const postImageInput = postForm ? postForm.querySelector('input[name="images"]') : null;
  const postImagePreview = postForm ? postForm.querySelector('[data-post-images-preview]') : null;
  let postImageUrls = [];
  const clearPostImageUrls = () => {
    postImageUrls.forEach((url) => URL.revokeObjectURL(url));
    postImageUrls = [];
  };
  const renderPostImages = () => {
    if (!postImageInput || !postImagePreview) return;
    clearPostImageUrls();
    const files = Array.from(postImageInput.files || []);
    if (!files.length) {
      postImagePreview.hidden = true;
      postImagePreview.innerHTML = '';
      return;
    }
    postImageUrls = files.map((file) => URL.createObjectURL(file));
    postImagePreview.hidden = false;
    postImagePreview.innerHTML = `<div class="moment-draft-images__note">已选择 ${files.length} 张图片（最多 9 张）</div>${postImageUrls
      .map(
        (url, index) =>
          `<div class="moment-draft-image"><img src="${url}" alt="待发布作品图片 ${index + 1}"><button type="button" data-remove-post-image="${index}" aria-label="移除这张图片">×</button></div>`,
      )
      .join('')}`;
  };
  postImageInput?.addEventListener('change', renderPostImages);
  postImagePreview?.addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-remove-post-image]');
    if (!removeButton || !postImageInput) return;
    const index = Number(removeButton.dataset.removePostImage);
    const files = Array.from(postImageInput.files || []);
    files.splice(index, 1);
    const transfer = new DataTransfer();
    files.forEach((file) => transfer.items.add(file));
    postImageInput.files = transfer.files;
    renderPostImages();
  });
  if (postForm) {
    const mediaRadios = postForm.querySelectorAll('input[name="mediaType"]');
    const imageZone = postForm.querySelector('[data-post-image-zone]');
    const imageLabel = postForm.querySelector('[data-post-image-label]');
    const videoCoverHint = postForm.querySelector('[data-video-cover-hint]');
    const videoZone = postForm.querySelector('.post-video-upload');
    const videoInput = postForm.querySelector('input[name="video"]');
    const syncMedia = () => {
      const mediaType = postForm.querySelector('input[name="mediaType"]:checked').value;
      const hasVideo = Boolean(videoInput && videoInput.files && videoInput.files[0]);
      if (imageZone) imageZone.hidden = mediaType === 'video' && !hasVideo;
      if (imageLabel) imageLabel.textContent = mediaType === 'video' ? '视频封面（选填）' : '作品图片（最多 9 张）';
      if (videoCoverHint) videoCoverHint.hidden = mediaType !== 'video';
      if (videoZone) videoZone.hidden = mediaType !== 'video';
      if (videoInput) videoInput.required = mediaType === 'video';
    };
    mediaRadios.forEach((radio) => radio.addEventListener('change', syncMedia));
    videoInput?.addEventListener('change', syncMedia);
    syncMedia();

    const visibilitySelect = postForm.querySelector('[name="visibility"]');
    const visibilityBox = postForm.querySelector('[data-visibility-users]');
    const visibilityList = postForm.querySelector('[data-visibility-list]');
    const visibilitySearch = postForm.querySelector('[data-visibility-search]');
    let visibilityUsers = [];
    const renderVisibilityUsers = (filter = '') => {
      if (!visibilityList) return;
      const needle = filter.trim().toLowerCase();
      visibilityList.innerHTML = visibilityUsers
        .filter((user) => !needle || `${user.nickname} ${user.username || ''}`.toLowerCase().includes(needle))
        .map(
          (user) => `<label class="visibility-user"><input type="checkbox" value="${escapeHtml(user.id)}"><span>${escapeHtml(user.nickname)}</span>${user.username ? `<small>@${escapeHtml(user.username)}</small>` : ''}</label>`,
        )
        .join('') || '<p class="faint" style="font-size:10px">没有可选的人。</p>';
    };
    api('/api/users/options')
      .then((result) => {
        visibilityUsers = result.users || [];
        renderVisibilityUsers();
      })
      .catch(() => {
        visibilityUsers = [];
        renderVisibilityUsers();
      });
    const syncVisibility = () => {
      const value = visibilitySelect ? visibilitySelect.value : 'public';
      if (visibilityBox) visibilityBox.hidden = !['whitelist', 'blacklist'].includes(value);
    };
    visibilitySelect?.addEventListener('change', syncVisibility);
    visibilitySearch?.addEventListener('input', () => renderVisibilityUsers(visibilitySearch.value));
    syncVisibility();

    postForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      showFormError(postForm, '');
      const mediaType = postForm.querySelector('input[name="mediaType"]:checked').value;
      const visibility = visibilitySelect ? visibilitySelect.value : 'public';
      const selectedUserIds = [...(visibilityList ? visibilityList.querySelectorAll('input[type="checkbox"]:checked') : [])].map((input) => input.value);
      if (['whitelist', 'blacklist'].includes(visibility) && !selectedUserIds.length) {
        return showFormError(postForm, visibility === 'whitelist' ? '请选择至少一个可见的人。' : '请选择至少一个不可见的人。');
      }
      const imageFiles = Array.from(postImageInput?.files || []);
      const title = postForm.title.value.trim();
      if (!title || title.length < 2) return showFormError(postForm, '作品名至少需要 2 个字符。');
      if (mediaType === 'image' && !imageFiles.length) return showFormError(postForm, '请上传至少一张作品图片。');
      if (mediaType === 'image' && imageFiles.length > 9) return showFormError(postForm, '最多上传 9 张作品图片。');
      const videoFile = videoInput && videoInput.files ? videoInput.files[0] : null;
      if (mediaType === 'video' && !videoFile) return showFormError(postForm, '请上传作品视频。');
      if (videoFile && videoFile.size > 50 * 1024 * 1024) {
        return showFormError(postForm, '视频不能超过 50MB。');
      }
      if (!postForm.policyAgreed.checked) {
        return showFormError(postForm, '请先确认原创与内容规则。');
      }
      const tags = postForm.tags.value
        .split(/[,，\s#]+/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 8);
      const button = postForm.querySelector('button[type="submit"]');
      setBusy(button, true, '正在提交…');
      try {
        const video = mediaType === 'video' ? await fileToRawDataUrl(videoFile) : '';
        let images = [];
        let image = '';
        if (mediaType === 'image') {
          for (const file of imageFiles) images.push(await fileToDataUrl(file));
          image = images[0] || '';
        } else if (imageFiles.length) {
          image = await fileToDataUrl(imageFiles[0]);
        } else if (mediaType === 'video') {
          image = await videoFileToCoverDataUrl(videoFile, 1);
          if (!image) {
            throw new Error('暂时无法自动生成视频封面，请手动选择一张封面后再发布。');
          }
        }
        const created = await api('/api/posts', {
          method: 'POST',
          body: {
            mediaType,
            image,
            images,
            video,
            visibility,
            allowedUserIds: visibility === 'whitelist' ? selectedUserIds : [],
            hiddenUserIds: visibility === 'blacklist' ? selectedUserIds : [],
            title,
            description: postForm.description.value.trim(),
            tags,
            policyAgreed: true,
          },
        });
        clearPostImageUrls();
        toast(created.post && created.post.status === 'approved' ? '作品已发布并公开。' : '作品已提交审核。', 'success');
        await renderStudio(root);
      } catch (error) {
        showFormError(postForm, error.message);
        setBusy(button, false);
      }
    });
  }

  root.querySelectorAll('[data-delete-post]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      const id = button.dataset.deletePost;
      const ok = await promptDialog({
        title: '删除这幅作品？',
        message: '删除后无法恢复。已经公开的作品也会从画廊消失。',
        label: '输入「删除」确认',
        placeholder: '删除',
        required: true,
        confirmText: '确认删除',
      });
      if (ok !== '删除') return;
      try {
        await api(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
        toast('作品已删除。');
        await renderStudio(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const applyButton = root.querySelector('[data-apply-moderator]');
  if (applyButton) {
    applyButton.addEventListener('click', async () => {
      const note = await promptDialog({
        title: '申请加入审核团队',
        message: '请简单说说你的创作经历，以及为什么想做审核员。屿主会看到这段话。',
        label: '申请理由',
        placeholder: '例如：画画五年，主要画 OC 和厚涂，想帮社区把好内容关。',
        required: true,
        confirmText: '提交申请',
      });
      if (!note) return;
      setBusy(applyButton, true);
      try {
        await api('/api/applications/moderator', { method: 'POST', body: { note } });
        toast('审核员申请已提交。', 'success');
        await renderStudio(root);
      } catch (error) {
        toast(error.message, 'error');
        setBusy(applyButton, false);
      }
    });
  }
}
