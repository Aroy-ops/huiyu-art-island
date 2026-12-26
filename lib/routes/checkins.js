'use strict';

const { ApiError } = require('../http');
const { get, post } = require('../router');
const { saveImage, saveVideo, deleteImage } = require('../images');
const { nowIso, dayKey } = require('../time');
const domain = require('../domain');
const validate = require('../validate');
const rateLimit = require('../ratelimit');
const config = require('../config');
const { hasRole } = require('../roles');

function registerCheckinRoutes() {
  get('/api/checkins', async (ctx) => {
    const checkins = domain.checkinsOf(ctx.store, ctx.user.id).map((checkin) => domain.serializeCheckin(ctx.store, checkin));
    return {
      ok: true,
      checkins,
      summary: ctx.user.role === 'admin' ? null : domain.checkinSummary(ctx.store, ctx.user),
    };
  });

  post('/api/checkins', async (ctx) => {
    if (ctx.user.role === 'admin') {
      throw new ApiError(400, '屿主不需要打卡。', 'admin');
    }
    if (domain.approvedCheckinCount(ctx.store, ctx.user) >= config.constants.checkinDays) {
      throw new ApiError(400, '你已经完成七日淬炼，不需要再打卡了。', 'completed');
    }
    const bucket = rateLimit.check(`checkin:${ctx.user.id}`, 6, 60 * 60 * 1000);
    if (!bucket.allowed) throw new ApiError(429, '提交太频繁了，请稍后再试。', 'rate_limit');
    if (!ctx.body.image) throw new ApiError(400, '请上传今天的绘画记录。', 'image_required');
    const medium = validate.oneOf(ctx.body.medium || 'hand', ['hand', 'digital'], '绘画方式');
    const note = validate.text(ctx.body.note, { max: 500, label: '创作随记' });
    const today = dayKey();
    const existing = domain.todayCheckin(domain.activeCheckinsOf(ctx.store, ctx.user.id), today);

    if (existing && existing.status === 'pending') {
      throw new ApiError(409, '今天的打卡已经提交，正在等待审核。', 'already_pending');
    }
    if (existing && existing.status === 'approved') {
      throw new ApiError(409, '今天已经打卡成功，明天再来。', 'already_done');
    }

    const image = saveImage(ctx.body.image, 'checkin');
    const thumb = ctx.body.thumb ? saveImage(ctx.body.thumb, 'checkin-thumb') : '';
    const processImage = ctx.body.processImage ? saveImage(ctx.body.processImage, 'process') : '';
    const processThumb = ctx.body.processThumb ? saveImage(ctx.body.processThumb, 'process-thumb') : '';
    const processVideo = ctx.body.processVideo ? saveVideo(ctx.body.processVideo, 'process') : '';
    let checkin;
    let replacedImage = '';
    let replacedThumb = '';
    let replacedProcessImage = '';
    let replacedProcessThumb = '';
    let replacedProcessVideo = '';
    if (existing && existing.status === 'rejected') {
      replacedImage = existing.image;
      replacedThumb = existing.thumb || '';
      replacedProcessImage = existing.processImage || '';
      replacedProcessThumb = existing.processThumb || '';
      replacedProcessVideo = existing.processVideo || '';
      existing.image = image;
      existing.thumb = thumb;
      existing.processImage = processImage;
      existing.processThumb = processThumb;
      existing.processVideo = processVideo;
      existing.medium = medium;
      existing.note = note;
      existing.status = 'pending';
      existing.submittedAt = nowIso();
      existing.reviewedAt = null;
      existing.reviewerId = null;
      existing.reviewerName = '';
      existing.reviewNote = '';
      checkin = existing;
    } else {
      const all = domain.activeCheckinsOf(ctx.store, ctx.user.id);
      checkin = {
        id: ctx.store.nextId('c'),
        userId: ctx.user.id,
        dayKey: today,
        seq: all.length + 1,
        image,
        thumb,
        processImage,
        processThumb,
        processVideo,
        medium,
        note,
        status: 'pending',
        createdAt: nowIso(),
        submittedAt: nowIso(),
        reviewedAt: null,
        reviewerId: null,
        reviewerName: '',
        reviewNote: '',
      };
      ctx.store.db.checkins.push(checkin);
    }

    ctx.store.addNotification(
      'u_admin',
      'checkin_pending',
      '有新的打卡待审核',
      `${ctx.user.nickname} 提交了第 ${checkin.seq} 天的绘画记录。`,
      '#/review?tab=checkins',
    );
    ctx.store.audit(ctx.user, 'checkin_submit', 'checkin', checkin.id, `第 ${checkin.seq} 天打卡`, ctx.ip);
    ctx.store.save();
    if (replacedImage) deleteImage(replacedImage);
    if (replacedThumb) deleteImage(replacedThumb);
    if (replacedProcessImage) deleteImage(replacedProcessImage);
    if (replacedProcessThumb) deleteImage(replacedProcessThumb);
    if (replacedProcessVideo) deleteImage(replacedProcessVideo);
    return {
      ok: true,
      checkin: domain.serializeCheckin(ctx.store, checkin),
      summary: domain.checkinSummary(ctx.store, ctx.user),
      message: `第 ${checkin.seq} 天打卡已提交，等待审核。`,
    };
  });

  get('/api/rules', async (ctx) => {
    return {
      ok: true,
      rules: [
        `注册后进入七日淬炼：累计通过 ${config.constants.checkinDays} 天，每天上传 1 幅绘画记录。`,
        '手绘请直接拍纸，不要只发截图；板绘请同时拍到绘画过程与所用软件界面。',
        '每一幅打卡由屿主或审核员逐幅查看；被驳回的当天可以重新提交。',
        '打卡可以间断，不需要连续；已经通过的天数会保留。',
        `累计 ${config.constants.checkinDays} 天全部通过后，转正申请会进入审核台，通过后正式成为岛民。`,
        '通过第 1 天审核打卡后，可以发布同人、OC、艺术作品；所有作品需审核后才会公开。',
        `在不同 ${config.constants.moderatorWorks} 天发布作品后，可以申请加入审核团队。`,
        `审核员超过 ${ctx.store.settings.moderatorInactiveDays} 天未登录，会自动失去审核资格。`,
        '短时间内在多个 IP 之间快速变动的账号，会被自动封禁。',
      ],
    };
  }, { public: true });
}

module.exports = { registerCheckinRoutes };
