'use strict';

const crypto = require('node:crypto');
const { nowIso } = require('./time');

/**
 * 到期的抽选自动开奖。每次调用只处理尚未开奖的抽选，
 * 重复调用不会重复通知。
 */
function settleDrawings(store, now = Date.now()) {
  let changed = false;
  for (const drawing of store.db.drawings || []) {
    if (drawing.status !== 'open') continue;
    const deadline = Date.parse(drawing.endsAt);
    if (Number.isFinite(deadline) && deadline > now) continue;
    const participants = [...new Set(Array.isArray(drawing.participantIds) ? drawing.participantIds : [])]
      .filter((id) => {
        const user = store.userById(id);
        return Boolean(user && user.status === 'active');
      });
    drawing.drawnAt = nowIso();
    if (!participants.length) {
      drawing.status = 'empty';
      drawing.winnerId = null;
      store.addNotification(
        drawing.userId,
        'drawing_ended',
        '抽选已结束',
        `你的抽选《${drawing.title}》到时间了，但没有人参与。`,
        '#/wishes',
      );
    } else {
      drawing.winnerId = participants[crypto.randomInt(participants.length)];
      drawing.status = 'drawn';
      const winner = store.userById(drawing.winnerId);
      store.addNotification(
        drawing.winnerId,
        'drawing_won',
        '你被抽中了',
        `恭喜！你在《${drawing.title}》中被抽中，可以给发布者留下建议或参考图。`,
        '#/wishes',
      );
      store.addNotification(
        drawing.userId,
        'drawing_drawn',
        '抽选已开奖',
        `《${drawing.title}》选中了 ${winner ? winner.nickname : '一位岛民'}，可以给对方发送图像了。`,
        '#/wishes',
      );
    }
    changed = true;
  }
  if (changed) store.save();
  return changed;
}

module.exports = { settleDrawings };
