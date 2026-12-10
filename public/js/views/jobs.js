import { api } from '../api.js';
import { state, canView, canFull } from '../store.js';
import {
  icon,
  escapeHtml,
  avatarHtml,
  formatDate,
  relativeTime,
  loadingBlock,
  emptyBlock,
  toast,
  setBusy,
  onboardingLockHtml,
} from '../ui.js';

function jobCard(type, info, data, onDone) {
  const label = type === 'teacher' ? '教师' : '审核员';
  const eligibility = data.canApply[type];
  const pending = data.applications.find(
    (application) => application.type === type && application.status === 'pending' && application.candidate && application.candidate.id === (state.me && state.me.id),
  );
  return `
    <article class="job-card">
      <div class="job-card__mark">${type === 'teacher' ? '师' : '审'}</div>
      <div class="job-card__body">
        <h3>${label}</h3>
        <p>${escapeHtml(info.description)}</p>
        ${type === 'teacher' ? `<span class="faint">当前粉丝：${info.fans || 0} / 100</span>` : ''}
        ${
          pending
            ? '<span class="job-status">申请中 · 等待投票</span>'
            : canFull()
              ? eligibility.eligible
                ? `<button class="btn btn--cinnabar btn--small" type="button" data-apply-job="${type}">申请${label}</button>`
                : `<span class="job-reason">${escapeHtml(eligibility.reason)}</span>`
              : '<span class="job-reason">完成十日淬炼后可以申请岗位。</span>'
        }
      </div>
    </article>`;
}

function applicationCard(app) {
  const canVote = app.canVote && canFull();
  const ends = new Date(app.endsAt);
  return `
    <article class="job-application">
      <div class="job-application__head">
        ${app.candidate ? avatarHtml(app.candidate, 'avatar--sm') : ''}
        <div>
          <strong>${app.candidate ? escapeHtml(app.candidate.nickname) : '匿名'} 申请${escapeHtml(app.typeLabel)}</strong>
          <small>${app.status === 'pending' ? `投票截止 ${formatDate(ends.toISOString(), true)}` : app.status === 'approved' ? '已通过' : '未通过'}</small>
        </div>
        <span class="job-status ${app.status === 'approved' ? 'is-approved' : app.status === 'rejected' ? 'is-rejected' : ''}">${app.status === 'pending' ? '投票中' : app.status === 'approved' ? '已通过' : '未通过'}</span>
      </div>
      <div class="job-votes">
        <div class="job-votes__bar"><span style="width:${app.votes.percent}%"></span></div>
        <span>${app.votes.yes} 赞成 · ${app.votes.no} 反对 · ${app.votes.percent}%</span>
      </div>
      ${
        canVote
          ? `<div class="job-vote-actions">
              <button class="btn btn--cinnabar btn--small" type="button" data-vote="${app.id}" data-value="yes">投赞成</button>
              <button class="btn btn--ghost btn--small" type="button" data-vote="${app.id}" data-value="no">投反对</button>
            </div>`
          : app.myVote
            ? `<span class="faint" style="font-size:10.5px">你已投${app.myVote === 'yes' ? '赞成' : '反对'}</span>`
            : ''
      }
    </article>`;
}

export async function renderJobs(root) {
  if (!canView()) {
    root.innerHTML = `<div class="page container container--narrow">${onboardingLockHtml(state.onboarding, { guest: !state.me })}</div>`;
    return;
  }
  root.innerHTML = `<div class="page container">${loadingBlock('正在打开岗位申请…')}</div>`;
  let data;
  try {
    data = await api('/api/jobs');
  } catch (error) {
    root.innerHTML = `<div class="page container">${emptyBlock('岗位申请暂时打不开', error.message)}</div>`;
    return;
  }
  if (!root.isConnected) return;
  const render = () => renderJobs(root);
  root.innerHTML = `
    <div class="page container">
      <div class="page-head">
        <div>
          <span class="eyebrow">Island offices</span>
          <h1>申请岗位</h1>
          <p>教师和审核员放在同一个岗位板块。申请后由全体岛民投票，2 天内赞成率达到 80% 才能通过。</p>
        </div>
      </div>
      <div class="job-grid">
        ${jobCard('teacher', data.requirements.teacher, data, render)}
        ${jobCard('reviewer', data.requirements.reviewer, data, render)}
      </div>
      <div class="section-head" style="margin-top:36px"><div><h2>投票中的申请</h2><p>每个账号对同一份申请只能投一次票；最低有效票数 ${data.minVotes} 票。</p></div></div>
      <div class="job-list">
        ${
          data.applications.length
            ? data.applications.map(applicationCard).join('')
            : emptyBlock('还没有岗位申请', '达到条件后，可以从上面的岗位卡片申请。')
        }
      </div>
    </div>`;
  root.querySelectorAll('[data-apply-job]').forEach((button) => {
    button.addEventListener('click', async () => {
      const type = button.dataset.applyJob;
      setBusy(button, true, '申请中…');
      try {
        await api('/api/jobs/apply', { method: 'POST', body: { type } });
        toast('岗位申请已提交，进入 2 天投票。', 'success');
        await render();
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
  root.querySelectorAll('[data-vote]').forEach((button) => {
    button.addEventListener('click', async () => {
      setBusy(button, true);
      try {
        await api(`/api/jobs/${encodeURIComponent(button.dataset.vote)}/vote`, {
          method: 'POST',
          body: { vote: button.dataset.value },
        });
        toast('投票已记录。', 'success');
        await render();
      } catch (error) {
        toast(error.message, 'error');
        setBusy(button, false);
      }
    });
  });
}
