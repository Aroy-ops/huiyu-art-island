import { state } from '../store.js';
import { escapeHtml, icon } from '../ui.js';

export async function renderRules(root) {
  const days = Array.from({ length: 7 }, (_, index) => `<span class="stamp stamp--approved">${index + 1}</span>`).join('');
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head">
        <div>
          <span class="eyebrow">The seven-day pact</span>
          <h1>七日淬炼</h1>
          <p>初屿没有一键注册。想留下，先画七天。</p>
        </div>
      </div>

      <div class="card card-pad" style="margin-bottom:22px">
        <div class="stamps" style="max-width:620px">${days}</div>
        <p class="muted" style="margin-top:18px;font-size:13px;line-height:1.9">
          注册账号后，你会成为一名「预备岛民」。每天上传一幅当天的绘画记录，
          累计通过七天即可；打卡可以间断，不需要连续。由屿主或审核员逐幅查看，七幅全部通过后，转正申请进入审核台，通过才算正式登岛。
        </p>
      </div>

      <div class="stack">
        <section class="settings-section">
          <h3>一、七日打卡</h3>
          <p>打卡看的是累计，不是完成度；也不需要连续打卡。草稿、练习、色稿都可以。</p>
          <ul class="rules-list">
            <li><b>每天 1 幅。</b>以站点时区（Asia/Shanghai）的自然日为准，过零点进入新的一天。</li>
            <li><b>可以间断。</b>昨天忘了也没关系，已通过的天数会保留，之后继续累计即可。不能补交过去的日期。</li>
            <li><b>当天可重交。</b>如果某一幅被驳回，当天还可以重新提交一次；驳回不算通过。</li>
            <li><b>自动转正申请。</b>累计七天的记录全部通过后，系统会自动把转正申请送入审核台。</li>
          </ul>
        </section>

        <section class="settings-section">
          <h3>二、作品与审核</h3>
          <p>通过第 1 天审核打卡后，就可以发布同人、OC、艺术三类作品。普通岛民的作品先审后发；屿主和宰相发布的作品直接公开。</p>
          <ul class="rules-list">
            <li><b>禁止 AI 融图与 AI 生图。</b>AI 融合、生成、扩图或把 AI 结果当手绘发布，都不被接受。审核与举报都会按此处理。</li>
            <li><b>过程提示。</b>手绘请直接拍纸，不要只发截图；板绘请同时拍到绘画过程和所用软件界面，否则审核会驳回。</li>
            <li><b>禁止搬运与抄袭。</b>转载、描图、抄袭、未经授权的二改都构成侵权；获得作者本人明确授权时，必须注明出处。</li>
            <li><b>尊重他人与言论边界。</b>不攻击、侮辱、歧视或骚扰其他岛民；可以讨论作品，但不要伤害创作者。</li>
            <li><b>禁止截图外传。</b>未经作者同意，不得把站内画作截图、保存或转发到其他网站、群聊和社交平台。</li>
            <li><b>同人请尊重原作。</b>涉及敏感题材时，审核团队会要求补充说明或调整。</li>
            <li><b>审核记录。</b>每次审核都会留下审核员、决定、时间和意见；作品页会展示公开的审核记录。</li>
            <li><b>搜索与标签。</b>画廊支持按作品名、说明、标签与作者昵称搜索，标签可以由岛民建立。</li>
          </ul>
        </section>

        <section class="settings-section">
          <h3>三、审核团队</h3>
          <p>审核团队不是头衔，是一份需要持续在场的工作。</p>
          <ul class="rules-list">
            <li><b>申请条件。</b>正式岛民在不同 ${state.site ? state.site.constants.moderatorWorks : 30} 天发布过作品后，可以在创作中心申请。</li>
          <li><b>屿主确认。</b>申请会进入审核台，由屿主决定是否加入审核团队；屿主也可以直接任命或直接撤销审核员。封臣提名的审核员必须由宰相或屿主批准后才能上任。</li>
            <li><b>可以审核什么。</b>审核员只能审核作品；打卡记录、举报、活动与转正申请由封臣、宰相与屿主处理；审核员申请与账号封禁只由屿主处理。</li>
            <li><b>监督审核。</b>审核员可以对其他审核员发起监督审核，所有在职审核员投票，超过 80% 同意时撤销其身份。</li>
            <li><b>闲置失效。</b>超过 ${state.site ? state.site.constants.moderatorInactiveDays : 30} 天未登录，审核员资格自动失效，降为正式岛民。</li>
          </ul>
        </section>

        <section class="settings-section">
          <h3>四、账号与安全</h3>
          <p>我们宁可慢一点，也不希望这里被批量账号和盗图淹没。</p>
          <ul class="rules-list">
            <li><b>账号与昵称分开。</b>账号唯一、不可更改，只用于登录；昵称唯一、可以修改，只用于展示。昵称不能与任何人的账号相同。</li>
            <li><b>IP 快速变动。</b>在 ${state.site ? state.site.constants.ipWindowMinutes : 5} 分钟内出现 ${state.site ? state.site.constants.ipDistinctLimit : 3} 个不同 IP，账号会被自动封禁。使用公共网络或频繁切换节点时请留意。</li>
            <li><b>封禁与解封。</b>封禁会立即退出当前设备。被封用户仍可登录查看封禁原因和封禁人，并提交申诉；申诉会送到屿主和宰相，审核通过后恢复账号。屿主或宰相封禁的账号，封臣无权解封。</li>
            <li><b>密码。</b>至少 8 位，同时包含字母和数字。不要在多个网站复用同一个密码。</li>
            <li><b>防骚扰。</b>可以关闭私信、拉黑具体用户；拉黑后对方无法给你发私信或评论你的作品。</li>
            <li><b>举报。</b>作品、评论与用户都可以举报，审核团队会留下处理记录。</li>
          </ul>
        </section>
      </div>

      <div style="margin-top:32px;display:flex;gap:12px;flex-wrap:wrap">
        ${
          state.me
            ? `<a class="btn btn--cinnabar" href="#/studio">进入创作中心 ${icon('arrow-right')}</a>`
            : `<a class="btn btn--cinnabar" href="#/register">开始七日淬炼 ${icon('arrow-right')}</a>
               <a class="btn btn--ghost" href="#/login">已有账号，登录</a>`
        }
      </div>
    </div>`;
}

export async function renderAnnouncements(root) {
  const announcement = (state.site && state.site.announcements) || {
    title: '上岛之前，请读这几条',
    subtitle: '初屿只接受真实、原创、被尊重的画。',
    items: [
      { title: '禁止 AI 融图与 AI 生图', body: '不接受 AI 融合、生成、扩图或把 AI 结果当作手绘作品发布。（备注：这不代表否定 AI；融图和生图功能在本网站不支持。）' },
      { title: '禁止搬运与盗图', body: '发布他人作品必须获得作者本人明确授权，并注明出处。' },
      { title: '禁止将画作截图外传', body: '未经作者同意，不得把站内画作截图、保存或转发到其他网站、群聊和社交平台。' },
      { title: '禁止描图与抄袭', body: '描图、抄袭、未经授权的二改都不被接受。请尊重他人的作品与创作过程。' },
      { title: '尊重他人，不发布不良言论', body: '不攻击、侮辱、歧视或骚扰其他岛民。可以讨论作品，但不要伤害创作者。' },
    ],
    footer: '违反规则的作品会被移除，账号可能被限制或封禁。',
  };
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="page-head">
        <div>
          <span class="eyebrow">Community notice</span>
          <h1>${escapeHtml(announcement.title)}</h1>
          <p>${escapeHtml(announcement.subtitle || '')}</p>
        </div>
      </div>
      <div class="announcement-page">
        ${announcement.items
          .map(
            (item, index) => `
              <article class="announcement-item announcement-item--page">
                <span class="announcement-num">${index + 1}</span>
                <div>
                  <strong>${escapeHtml(item.title)}</strong>
                  <p>${escapeHtml(item.body)}</p>
                </div>
              </article>`,
          )
          .join('')}
      </div>
      <div class="card card-pad" style="margin-top:22px">
        <p class="muted" style="font-size:12.5px;line-height:1.9">${escapeHtml(announcement.footer || '')}</p>
        <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn btn--ghost btn--small" href="#/rules">查看完整规则</a>
          ${state.me ? `<a class="btn btn--cinnabar btn--small" href="#/studio">进入创作中心 ${icon('arrow-right')}</a>` : `<a class="btn btn--cinnabar btn--small" href="#/register">申请登岛 ${icon('arrow-right')}</a>`}
        </div>
      </div>
    </div>`;
}

export async function renderNotFound(root) {
  root.innerHTML = `
    <div class="page container container--narrow">
      <div class="gallery-empty">
        <div class="seal">404</div>
        <h3>这片海还没有画</h3>
        <p>页面可能已经离开，或者链接写错了。</p>
        <div style="margin-top:18px"><a class="btn btn--ghost btn--small" href="#/">回到初屿</a></div>
      </div>
    </div>`;
}
