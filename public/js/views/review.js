import { api } from '../api.js';
import { state, hasRole, hasAnyRole } from '../store.js';
import {
  icon,
  escapeHtml,
  categoryName,
  avatarHtml,
  statusChip,
  formatDate,
  relativeTime,
  lightbox,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  promptDialog,
  confirmDialog,
} from '../ui.js';

const TAB_META = [
  { key: 'checkins', label: '打卡审核' },
  { key: 'formal', label: '转正申请' },
  { key: 'posts', label: '作品审核' },
  { key: 'reports', label: '举报处理' },
  { key: 'events', label: '活动申请' },
  { key: 'oversight', label: '监督审核' },
  { key: 'moderators', label: '审核员申请' },
];

function itemUser(user) {
  return `
    <div class="application-profile" style="margin-top:0">
      ${avatarHtml(user, 'avatar--sm')}
      <div>
        <div class="name" style="font-size:14px">${escapeHtml(user.nickname)}</div>
        <div class="meta">${user.username ? `@${escapeHtml(user.username)} · ` : ''}${formatDate(user.createdAt)} 上岛</div>
      </div>
    </div>`;
}

function reviewActions(type, id, { approve = true, reject = true } = {}) {
  return `
    <div class="review-actions">
      ${approve ? `<button class="btn btn--cinnabar btn--small" type="button" data-review data-type="${type}" data-id="${escapeHtml(id)}" data-decision="approve">${icon('check')}通过</button>` : ''}
      ${reject ? `<button class="btn btn--danger btn--small" type="button" data-review data-type="${type}" data-id="${escapeHtml(id)}" data-decision="reject">${icon('x')}驳回</button>` : ''}
      <span class="faint" style="font-size:10.5px;margin-left:auto">驳回时需要写明原因</span>
    </div>`;
}

function checkinItem(item) {
  return `
    <article class="review-item">
      <div class="review-item__media" data-lightbox="${escapeHtml(item.image)}" data-lightbox-alt="${escapeHtml(item.user.nickname)} 第 ${item.seq} 天">
        <img src="${escapeHtml(item.image)}" alt="第 ${item.seq} 天打卡" loading="lazy">
      </div>
      <div class="review-item__body">
        <div class="review-item__top">
          <div>
            <div class="review-item__title">第 ${item.seq} 天 · 绘画记录</div>
            <div class="review-item__sub"><span>${escapeHtml(item.user.nickname)}</span><span>·</span><span>${item.medium === 'digital' ? '板绘' : item.medium === 'hand' ? '手绘' : '绘画'}</span><span>·</span><span>${formatDate(item.dayKey)}</span><span>·</span><span>${relativeTime(item.submittedAt)}提交</span></div>
          </div>
          <span class="role-badge role-badge--pending">待审核</span>
        </div>
        ${item.note ? `<p class="review-item__desc">${escapeHtml(item.note)}</p>` : '<p class="review-item__desc faint">作者没有写随记。</p>'}
        ${
          item.processImage
            ? `<div class="process-proof" data-lightbox="${escapeHtml(item.processImage)}" data-lightbox-alt="绘画过程/软件截图"><img src="${escapeHtml(item.processImage)}" alt="绘画过程/软件截图" loading="lazy"><span>绘画过程 / 软件截图</span></div>`
            : ''
        }
        ${
          item.processVideo
            ? `<div class="process-proof process-proof--video"><video src="${escapeHtml(item.processVideo)}" controls playsinline preload="metadata"></video><span>绘画过程视频</span></div>`
            : ''
        }
        ${
          !item.processImage && !item.processVideo && item.medium === 'digital'
            ? '<p class="process-missing">板绘未附过程图或过程视频</p>'
            : ''
        }
        <div class="review-item__meta">${itemUser(item.user)}</div>
        ${reviewActions('checkins', item.id)}
      </div>
    </article>`;
}

function postItem(item) {
  return `
    <article class="review-item">
      <div class="review-item__media" data-lightbox="${escapeHtml(item.image)}" data-lightbox-alt="${escapeHtml(item.title)}">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">
      </div>
      <div class="review-item__body">
        <div class="review-item__top">
          <div>
            <div class="review-item__title">${escapeHtml(item.title)}</div>
            <div class="review-item__sub"><span>${escapeHtml(item.author.nickname)}</span><span>·</span><span>${relativeTime(item.createdAt)}提交</span></div>
          </div>
          <span class="role-badge role-badge--pending">待审核</span>
        </div>
        ${item.description ? `<p class="review-item__desc">${escapeHtml(item.description)}</p>` : ''}
        ${item.tags.length ? `<div class="work-tags" style="margin-top:10px">${item.tags.map((tag) => `<span class="tag"># ${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
        ${reviewActions('posts', item.id)}
      </div>
    </article>`;
}

function formalItem(item) {
  return `
    <article class="review-item">
      <div class="review-item__media" style="cursor:default">
        ${item.checkins[0] ? `<img src="${escapeHtml(item.checkins[0].image)}" alt="打卡作品" loading="lazy">` : '<div class="loading-block">没有打卡图片</div>'}
      </div>
      <div class="review-item__body">
        <div class="review-item__top">
          <div>
            <div class="review-item__title">${escapeHtml(item.user.nickname)} 的转正申请</div>
<div class="review-item__sub"><span>累计通过 ${item.checkins.length} 天打卡</span><span>·</span><span>${relativeTime(item.createdAt)}提交</span></div>
          </div>
          <span class="role-badge role-badge--pending">待转正</span>
        </div>
        ${itemUser(item.user)}
        <div class="checklist">
<span>✓ 累计七日</span>
          <span>✓ 七幅全部通过</span>
          ${item.eligibility && item.eligibility.currentCheckinsEligible ? '<span>✓ 当前仍满足条件</span>' : '<span style="background:var(--red-bg);color:var(--cinnabar)">当前记录已不满足</span>'}
        </div>
        <div class="checkin-grid">
          ${item.checkins
            .map(
              (checkin) => `
                <div class="checkin-mini" data-lightbox="${escapeHtml(checkin.image)}" data-lightbox-alt="第 ${checkin.seq} 天">
                  <img src="${escapeHtml(checkin.image)}" alt="" loading="lazy"><span>${checkin.seq}</span>
                </div>`,
            )
            .join('')}
        </div>
        ${reviewActions('formal', item.id)}
      </div>
    </article>`;
}

function moderatorItem(item) {
  const eligibility = item.eligibility || { distinctDays: 0, approvedWorks: 0, required: 30 };
  const cover = item.works && item.works.length ? item.works[0] : '';
  return `
    <article class="review-item">
      <div class="review-item__media" style="cursor:default;display:grid;place-items:center;background:rgba(49,95,90,.08)">
        ${cover ? `<img src="${escapeHtml(cover)}" alt="申请人作品" loading="lazy">` : `<span style="color:var(--teal)">${icon('shield')}</span>`}
      </div>
      <div class="review-item__body">
        <div class="review-item__top">
          <div>
            <div class="review-item__title">${escapeHtml(item.user.nickname)} 想加入审核团队</div>
            <div class="review-item__sub"><span>${relativeTime(item.createdAt)}申请</span></div>
          </div>
          <span class="role-badge role-badge--moderator">审核员申请</span>
        </div>
        ${itemUser(item.user)}
        <div class="checklist">
          <span>${eligibility.distinctDays} / ${eligibility.required} 天发布作品</span>
          <span>${eligibility.approvedWorks} 幅已通过</span>
          ${eligibility.eligible ? '<span>✓ 满足条件</span>' : '<span style="background:var(--red-bg);color:var(--cinnabar)">已不满足条件</span>'}
        </div>
        ${item.note ? `<p class="review-item__desc" style="margin-top:12px">申请理由：${escapeHtml(item.note)}</p>` : ''}
        ${reviewActions('moderators', item.id)}
      </div>
    </article>`;
}

function reportItem(item) {
  const target = item.target;
  const targetHtml =
    target && target.type === 'post'
      ? `<a href="#/work/${escapeHtml(target.id)}">《${escapeHtml(target.title)}》</a>`
      : target && target.type === 'comment'
        ? `评论：「${escapeHtml(target.content.slice(0, 80))}」`
        : target
          ? `用户：${escapeHtml(target.nickname)}`
          : '对象已不存在';
  const canBan = state.me && ['admin', 'lord'].includes(state.me.role);
  return `
    <article class="review-item review-item--report">
      <div class="review-item__media" style="cursor:default;display:grid;place-items:center;background:rgba(176,57,45,.06)">
        ${target && target.type === 'post' ? `<img src="${escapeHtml(target.image)}" alt="" loading="lazy">` : `<span style="color:var(--cinnabar)">${icon('alert')}</span>`}
      </div>
      <div class="review-item__body">
        <div class="review-item__top">
          <div>
            <div class="review-item__title">举报：${escapeHtml(item.reasonLabel)}</div>
            <div class="review-item__sub"><span>${relativeTime(item.createdAt)}提交</span><span>·</span><span>对象：${targetHtml}</span></div>
          </div>
          <span class="role-badge role-badge--pending">待处理</span>
        </div>
        <div class="report-meta">
          <span>举报人：${escapeHtml(item.reporter ? item.reporter.nickname : '匿名')}</span>
          ${item.detail ? `<span>补充：${escapeHtml(item.detail)}</span>` : ''}
        </div>
        ${
          target && target.type === 'comment'
            ? `<div class="report-quote">${escapeHtml(target.content)}</div>`
            : target && target.type === 'user'
              ? `<div class="report-meta"><span>当前身份：${escapeHtml(target.role)}</span><span>状态：${escapeHtml(target.status)}</span></div>`
              : ''
        }
        <div class="review-actions">
          ${
            target && target.type === 'user' && !canBan
              ? '<span class="faint" style="font-size:11px">用户举报只能由屿主处理</span>'
              : `<button class="btn btn--cinnabar btn--small" type="button" data-report-action="resolve" data-id="${escapeHtml(item.id)}">${icon('check')}处理成立</button>`
          }
          <button class="btn btn--ghost btn--small" type="button" data-report-action="dismiss" data-id="${escapeHtml(item.id)}">驳回举报</button>
          <span class="faint" style="font-size:10.5px;margin-left:auto">处理动作会记录在审核日志</span>
        </div>
      </div>
    </article>`;
}

function eventItem(item) {
  return `
    <article class="review-item">
      <div class="review-item__media" style="cursor:default">
        ${item.cover ? `<img src="${escapeHtml(item.cover)}" alt="${escapeHtml(item.title)}" loading="lazy">` : `<div class="loading-block">${icon('spark')}</div>`}
      </div>
      <div class="review-item__body">
        <div class="review-item__top">
          <div>
            <div class="review-item__title">${escapeHtml(item.title)}</div>
            <div class="review-item__sub"><span>${formatDate(item.startDate)} — ${formatDate(item.endDate)}</span><span>·</span><span>${escapeHtml(item.creator.nickname)} 发起</span></div>
          </div>
          <span class="role-badge role-badge--pending">待审核</span>
        </div>
        <p class="review-item__desc">${escapeHtml(item.description)}</p>
        ${reviewActions('events', item.id)}
      </div>
    </article>`;
}

function oversightSection(oversight) {
  if (!oversight) return '';
  const moderators = oversight.moderators || [];
  const cases = oversight.cases || [];
  const closed = oversight.closed || [];
  const isAdmin = state.me && state.me.role === 'admin';
  return `
    <div class="oversight-grid">
      <section class="card card-pad">
        <div class="card-head" style="padding:0 0 16px;border:0">
          <div><h3>审核员监督</h3><p>其他审核员投票，超过 80% 同意时撤销身份。</p></div>
        </div>
        <div class="oversight-moderators">
          ${moderators
            .filter((moderator) => !state.me || moderator.id !== state.me.id)
            .map(
              (moderator) => `
                <div class="oversight-moderator">
                  ${avatarHtml(moderator, 'avatar--sm')}
                  <div><strong>${escapeHtml(moderator.nickname)}</strong><span>参与审核 ${moderator.reviews} 次</span></div>
                  ${
                    isAdmin
                      ? `<button class="link-btn link-btn--danger" type="button" data-oversight-revoke="${escapeHtml(moderator.id)}">直接撤销</button>`
                      : `<button class="btn btn--ghost btn--small" type="button" data-oversight-open="${escapeHtml(moderator.id)}" ${moderator.hasOpenCase ? 'disabled' : ''}>${moderator.hasOpenCase ? '审核中' : '发起监督'}</button>`
                  }
                </div>`,
            )
            .join('') || '<p class="faint" style="font-size:12px">目前没有其他审核员。</p>'}
        </div>
      </section>
      <section class="card card-pad">
        <div class="card-head" style="padding:0 0 16px;border:0">
          <div><h3>进行中的监督审核</h3><p>所有在职审核员投票后自动结算。</p></div>
        </div>
        ${
          cases.length
            ? cases
                .map(
                  (item) => `
                    <div class="oversight-case">
                      <div class="oversight-case__head">
                        <strong>${escapeHtml(item.target.nickname)}</strong>
                        <span>${item.yes} 同意 / ${item.no} 反对 · ${item.votesCast}/${item.eligible} 已投</span>
                      </div>
                      <p>${escapeHtml(item.reason)}</p>
                      <div class="oversight-votes">
                        ${
                          item.canVote
                            ? `<button class="btn btn--cinnabar btn--small" type="button" data-oversight-vote="${escapeHtml(item.id)}" data-vote="approve">同意撤销</button>
                               <button class="btn btn--ghost btn--small" type="button" data-oversight-vote="${escapeHtml(item.id)}" data-vote="reject">保留</button>`
                            : `<span class="faint" style="font-size:11px">${item.myVote ? `你已投：${item.myVote === 'approve' ? '同意撤销' : '保留'}` : '等待审核员投票'}</span>`
                        }
                      </div>
                    </div>`,
                )
                .join('')
            : '<p class="faint" style="font-size:12px">没有进行中的监督审核。</p>'
        }
        ${
          closed.length
            ? `<div class="oversight-closed"><h4>最近结果</h4>${closed
                .map(
                  (item) => `<div><span>${escapeHtml(item.target.nickname)}</span><b>${item.status === 'revoked' ? '已撤销' : '保留'}</b></div>`,
                )
                .join('')}</div>`
            : ''
        }
      </section>
    </div>`;
}

export async function renderReview(root, query) {
  root.innerHTML = `<div class="page container">${loadingBlock('正在整理待审的画…')}</div>`;
  let data;
  let oversight = null;
  try {
    [data, oversight] = await Promise.all([
      api('/api/review/queue'),
      api('/api/reviewer-reviews').catch(() => null),
    ]);
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('审核台暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;

  const isAdmin = hasRole(state.me, 'admin');
  const canReviewOther = hasAnyRole(state.me, ['admin', 'lord', 'chancellor']);
  const availableTabs = TAB_META.filter(
    (tab) => {
      if (tab.key === 'posts') return true;
      if (tab.key === 'moderators') return isAdmin;
      if (tab.key === 'oversight') {
        return isAdmin || (hasRole(state.me, 'moderator') && canReviewOther);
      }
      return canReviewOther;
    },
  );
  let tab = query.get('tab') || 'checkins';
  if (!availableTabs.some((item) => item.key === tab)) tab = availableTabs[0]?.key || 'posts';
  const items = data[tab] || [];
  const counts = data.counts || {};
  const emptyLabel = { checkins: '打卡记录', formal: '转正申请', posts: '作品', reports: '举报', events: '活动申请', oversight: '监督审核', moderators: '审核员申请' }[tab] || '内容';

  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Review desk</span>
          <h1>审核台</h1>
          <p>认真看每一幅画，也认真对待每一个想留下的人。</p>
        </div>
        <div class="page-head__side">
          <div class="review-summary">
            ${canReviewOther ? `<div class="summary-pill"><b>${counts.checkins || 0}</b><span>待审打卡</span></div>` : ''}
            <div class="summary-pill"><b>${counts.posts || 0}</b><span>待审作品</span></div>
            ${canReviewOther ? `<div class="summary-pill"><b>${counts.reports || 0}</b><span>待处理举报</span></div>
            <div class="summary-pill"><b>${counts.events || 0}</b><span>活动申请</span></div>
            <div class="summary-pill"><b>${counts.formal || 0}</b><span>待转正</span></div>` : ''}
          </div>
        </div>
      </div>
      <div class="tabs">
        ${availableTabs
          .map(
            (item) => `
              <a class="tab ${tab === item.key ? 'is-active' : ''}" href="#/review?tab=${item.key}">
                ${item.label}<span class="n">${item.key === 'oversight' ? (oversight ? oversight.cases.length : 0) : counts[item.key] || 0}</span>
              </a>`,
          )
          .join('')}
      </div>
      <div class="review-list" data-review-list>
        ${
          tab === 'oversight'
            ? oversightSection(oversight)
            : items.length
              ? items
                  .map((item) =>
                    tab === 'checkins'
                      ? checkinItem(item)
                      : tab === 'posts'
                        ? postItem(item)
                        : tab === 'formal'
                          ? formalItem(item)
                          : tab === 'reports'
                            ? reportItem(item)
                            : tab === 'events'
                              ? eventItem(item)
                              : moderatorItem(item),
                  )
                  .join('')
              : `<div class="review-empty"><div class="seal">清</div><h3>这一栏已经清空</h3><p>暂时没有待处理的${emptyLabel}。</p></div>`
        }
      </div>
    </div>`;

  root.querySelectorAll('[data-lightbox]').forEach((node) => {
    if (node.style.cursor === 'default') return;
    node.addEventListener('click', () => lightbox(node.dataset.lightbox, node.dataset.lightboxAlt || ''));
  });

  const reload = async () => {
    await renderReview(root, new URLSearchParams({ tab }));
    window.Huiyu?.refreshShell?.();
  };

  const list = root.querySelector('[data-review-list]');
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-review]');
    if (button) {
      const type = button.dataset.type;
      const id = button.dataset.id;
      const decision = button.dataset.decision;
      let note = '';
      if (decision === 'reject') {
        note = await promptDialog({
          title: '写下驳回原因',
          message: '这段话会展示给作者，请具体、克制、有帮助。',
          label: '审核意见',
          placeholder: '例如：画面完整度还不够，建议把光源统一后再提交。',
          required: true,
          confirmText: '确认驳回',
        });
        if (!note) return;
      } else if (type === 'formal' || type === 'moderators') {
        const ok = await confirmDialog({
          title: type === 'formal' ? '确认让 TA 转正？' : '确认加入审核团队？',
          message:
            type === 'formal'
              ? '通过后，对方会成为正式岛民，可以发布作品。这个操作会记录在日志里。'
              : '通过后，对方将可以审核作品、打卡与转正申请。请确认你了解 TA 的创作记录。',
          confirmText: '确认通过',
        });
        if (!ok) return;
      }
      setBusy(button, true, decision === 'approve' ? '通过中…' : '驳回中…');
      try {
        const result = await api(`/api/review/${type}/${encodeURIComponent(id)}`, {
          method: 'POST',
          body: { decision, note },
        });
        toast(result.message || '审核完成。', 'success');
        await reload();
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
      return;
    }

    const reportButton = event.target.closest('[data-report-action]');
    if (reportButton) {
      const action = reportButton.dataset.reportAction;
      const id = reportButton.dataset.id;
      let note = '';
      if (action === 'resolve') {
        note = await promptDialog({
          title: '确认举报成立',
          message: '作品会被移除；评论会被隐藏；用户举报会由屿主封号。请写下处理说明。',
          label: '处理说明',
          placeholder: '例如：确认使用 AI 融图，移出画廊并提醒作者。',
          required: true,
          confirmText: '确认处理',
        });
        if (!note) return;
      } else {
        const ok = await confirmDialog({
          title: '驳回这条举报？',
          message: '举报会被标记为未成立，内容保持原样。',
          confirmText: '确认驳回',
        });
        if (!ok) return;
      }
      setBusy(reportButton, true);
      try {
        const result = await api(`/api/review/reports/${encodeURIComponent(id)}`, {
          method: 'POST',
          body: { decision: action, note },
        });
        toast(result.message || '举报已处理。', 'success');
        await reload();
      } catch (error) {
        toast(error.message, 'error');
        setBusy(reportButton, false);
      }
      return;
    }

    const openButton = event.target.closest('[data-oversight-open]');
    if (openButton) {
      const reason = await promptDialog({
        title: '发起审核员监督',
        message: '这会通知所有审核员投票。超过 80% 同意时，对方会被撤销审核员身份。',
        label: '监督理由',
        placeholder: '请具体说明问题，例如多次未按规则审核、长期不处理队列。',
        required: true,
        confirmText: '发起监督',
      });
      if (!reason) return;
      setBusy(openButton, true);
      try {
        await api('/api/reviewer-reviews', { method: 'POST', body: { targetId: openButton.dataset.oversightOpen, reason } });
        toast('监督审核已发起。', 'success');
        await reload();
      } catch (error) {
        toast(error.message, 'error');
        setBusy(openButton, false);
      }
      return;
    }

    const voteButton = event.target.closest('[data-oversight-vote]');
    if (voteButton) {
      setBusy(voteButton, true);
      try {
        const result = await api(`/api/reviewer-reviews/${encodeURIComponent(voteButton.dataset.oversightVote)}/vote`, {
          method: 'POST',
          body: { vote: voteButton.dataset.vote },
        });
        toast(result.message || '投票已记录。', result.revoked ? 'success' : 'default');
        await reload();
      } catch (error) {
        toast(error.message, 'error');
        setBusy(voteButton, false);
      }
      return;
    }

    const revokeButton = event.target.closest('[data-oversight-revoke]');
    if (revokeButton) {
      const ok = await confirmDialog({
        title: '直接撤销审核员身份？',
        message: '屿主可以直接撤销，不需要投票。对方会降为正式岛民。',
        confirmText: '直接撤销',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/api/admin/users/${encodeURIComponent(revokeButton.dataset.oversightRevoke)}/role`, {
          method: 'POST',
          body: { role: 'member' },
        });
        toast('审核员身份已撤销。', 'success');
        await reload();
      } catch (error) {
        toast(error.message, 'error');
      }
    }
  });
}
