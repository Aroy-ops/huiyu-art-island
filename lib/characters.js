'use strict';

const DEFAULT_CHARACTER_LINES = {
  guard: {
    intro: '新人？让我看看你的能耐',
    sequence: [
      '有点意思',
      '我承认你的勇气',
      '你确实出乎意料',
      '又见面了',
      '我很期待能在平时看到你',
      '我想让你快点进去，但暴君不会同意的',
      '马上你就通过考验了',
      '还有一天',
      '恭喜你有资格进去了',
    ],
    idle: [
      '好想回家',
      '你很无聊吧',
      '什么时候下班',
      '暴君没事就逛逛，我都不能摸鱼了',
      '我的小猫在家等我',
      '别偷溜进去',
      '外来人必须经过严苛的考验',
      '嗯？',
      '我昨天向神父祈祷了，我今天可以休息',
    ],
  },
  painter: {
    intro: '发布画作吗？',
    sequence: ['你知道神父吗？', '我讨厌神父', '他是个骗子，向他祈祷根本没用'],
    idle: ['有趣的作品', '交给我，一定让你失望', '别去神父那里祈祷', '守卫的敬业程度我完全做不到'],
  },
  priest: {
    intro: '迷路的羔羊，让主来帮你',
    sequence: [
      '我可以实现你的愿望',
      '相信我，我不会让你失望',
      '除了某个人的愿望，我从来没失手过',
      '你知道作品管理员吧，能告诉我他的近况吗？',
      '你的愿望主会帮你完成的',
    ],
    idle: [
      '我可以实现你的愿望',
      '相信我，我不会让你失望',
      '除了某个人的愿望，我从来没失手过',
      '你知道作品管理员吧，能告诉我他的近况吗？',
      '你的愿望主会帮你完成的',
    ],
  },
  tyrant: {
    intro: '抬头。你站在谁的面前？',
    sequence: ['跪下。', '你的声音，我听见了。'],
    idle: ['暴君在看。', '说。', '别让我等。', '你只有一次机会。'],
  },
  executioner: {
    intro: '把头放上来。',
    sequence: ['别动。', '很快就结束了。'],
    idle: ['跪下。', '时间到了。', '刀很快。', '我不问原因。'],
  },
};

function cleanList(value, fallback, max = 20) {
  if (!Array.isArray(value)) return [...fallback];
  const list = value
    .filter((line) => typeof line === 'string')
    .map((line) => line.trim().slice(0, 160))
    .filter(Boolean)
    .slice(0, max);
  return list.length ? list : [...fallback];
}

function normalizeCharacterLines(input) {
  const source = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const key of ['guard', 'painter', 'priest', 'tyrant', 'executioner']) {
    const base = DEFAULT_CHARACTER_LINES[key];
    const item = source[key] && typeof source[key] === 'object' ? source[key] : {};
    result[key] = {
      intro:
        typeof item.intro === 'string' && item.intro.trim()
          ? item.intro.trim().slice(0, 160)
          : base.intro,
      sequence: cleanList(item.sequence, base.sequence),
      idle: cleanList(item.idle, base.idle),
    };
  }
  return result;
}

module.exports = { DEFAULT_CHARACTER_LINES, normalizeCharacterLines };
