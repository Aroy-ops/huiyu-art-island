import { api } from './api.js';
import { escapeHtml, openModal, setBusy, toast } from './ui.js';

const REASONS = [
  ['ai', 'AI 融图 / AI 生图'],
  ['repost', '搬运 / 盗用作品'],
  ['screenshot', '截图外传'],
  ['harassment', '骚扰 / 攻击'],
  ['other', '其他'],
];

export function openReportModal({ type, id, title }) {
  return openModal({
    title: '举报',
    subtitle: title ? `关于「${title}」` : '请选择最接近的原因',
    body: `
      <label class="field">
        <span class="field-label">举报原因</span>
        <select class="select" name="reason">
          ${REASONS.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
        </select>
      </label>
      <label class="field" style="margin-top:14px">
        <span class="field-label">补充说明 <span class="faint">（选填）</span></span>
        <textarea class="textarea" name="detail" maxlength="500" placeholder="请尽量具体，方便审核团队判断。"></textarea>
      </label>
      <div class="field-error" data-error></div>`,
    footer: `
      <button class="btn btn--ghost btn--small" type="button" data-cancel>取消</button>
      <button class="btn btn--danger btn--small" type="button" data-submit>提交举报</button>`,
    onMount(element, close) {
      element.querySelector('[data-cancel]').addEventListener('click', close);
      element.querySelector('[data-submit]').addEventListener('click', async () => {
        const reason = element.querySelector('[name="reason"]').value;
        const detail = element.querySelector('[name="detail"]').value.trim();
        const button = element.querySelector('[data-submit]');
        setBusy(button, true, '提交中…');
        try {
          const result = await api('/api/reports', {
            method: 'POST',
            body: { targetType: type, targetId: id, reason, detail },
          });
          close();
          toast(result.message || '举报已提交。', 'success');
        } catch (error) {
          element.querySelector('[data-error]').textContent = error.message;
          setBusy(button, false);
        }
      });
    },
  });
}
