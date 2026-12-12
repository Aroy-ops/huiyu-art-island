import { api } from './api.js';
import { state } from './store.js';

const FALLBACK = {
  guard: {
    intro: '新人？让我看看你的能耐',
    sequence: ['有点意思', '我承认你的勇气', '你确实出乎意料', '又见面了', '我很期待能在平时看到你', '我想让你快点进去，但暴君不会同意的', '马上你就通过考验了', '还有一天', '恭喜你有资格进去了'],
    idle: ['好想回家', '你很无聊吧', '什么时候下班', '暴君没事就逛逛，我都不能摸鱼了', '我的小猫在家等我', '别偷溜进去', '外来人必须经过严苛的考验', '嗯？', '我昨天向神父祈祷了，我今天可以休息'],
  },
  painter: {
    intro: '发布画作吗？',
    sequence: ['你知道神父吗？', '我讨厌神父', '他是个骗子，向他祈祷根本没用'],
    idle: ['有趣的作品', '交给我，一定让你失望', '别去神父那里祈祷', '守卫的敬业程度我完全做不到'],
  },
  priest: {
    intro: '迷路的羔羊，让主来帮你',
    sequence: ['我可以实现你的愿望', '相信我，我不会让你失望', '除了某个人的愿望，我从来没失手过', '你知道作品管理员吧，能告诉我他的近况吗？', '你的愿望主会帮你完成的'],
    idle: ['我可以实现你的愿望', '相信我，我不会让你失望', '除了某个人的愿望，我从来没失手过', '你知道作品管理员吧，能告诉我他的近况吗？', '你的愿望主会帮你完成的'],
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

export async function loadCharacterLines() {
  try {
    const data = await api('/api/characters');
    return data.characters || FALLBACK;
  } catch {
    return FALLBACK;
  }
}

function storageKey(key) {
  return `huiyu:character:${key}:${state.me ? state.me.id : 'guest'}`;
}

function readState(key) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(key)) || '{}') || {};
  } catch {
    return {};
  }
}

function writeState(key, value) {
  try {
    localStorage.setItem(storageKey(key), JSON.stringify(value));
  } catch {
    // 本地存储不可用时，角色仍然能说话，只是不记忆进度。
  }
}

function pick(list) {
  return list.length ? list[Math.floor(Math.random() * list.length)] : '';
}

export function mountCharacter(element, key, lines, { total = 0 } = {}) {
  if (!element || !lines) return;
  const config = lines[key] || FALLBACK[key];
  if (!config) return;
  // 同一个节点只挂一个对话框，避免重复点击后出现多个复制品。
  if (element.dataset.characterMounted === '1') return;
  element.dataset.characterMounted = '1';
  element.querySelectorAll(':scope > .character-bubble').forEach((node) => node.remove());
  const bubble = document.createElement('div');
  bubble.className = 'character-bubble';
  bubble.hidden = true;
  bubble.dataset.speaker = key === 'guard' ? '守卫' : key === 'painter' ? '作品管理员' : key === 'tyrant' ? '屿主' : key === 'executioner' ? '刽子手' : '神父';
  element.append(bubble);
  element.querySelectorAll('img').forEach((image) => {
    image.draggable = false;
    image.setAttribute('draggable', 'false');
  });
  element.addEventListener('selectstart', (event) => event.preventDefault());
  element.setAttribute('role', 'button');
  element.setAttribute('tabindex', '0');
  element.setAttribute('aria-label', `${key === 'guard' ? '守卫' : key === 'painter' ? '作品管理员' : key === 'tyrant' ? '屿主' : key === 'executioner' ? '刽子手' : '神父'}，点击对话`);

  let hideTimer = null;
  const say = (text) => {
    if (!text) return;
    bubble.textContent = text;
    bubble.hidden = false;
    bubble.classList.remove('is-visible');
    // 下一帧重新触发过渡
    requestAnimationFrame(() => bubble.classList.add('is-visible'));
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      bubble.classList.remove('is-visible');
      setTimeout(() => {
        bubble.hidden = true;
      }, 180);
    }, 6500);
  };

  const speak = () => {
    const saved = readState(key);
    if (!saved.intro) {
      saved.intro = true;
      writeState(key, saved);
      say(config.intro);
      return;
    }

    if (key === 'guard') {
      const spoken = Number(saved.spoken) || 0;
      if (total > spoken && config.sequence.length) {
        const index = Math.min(spoken, config.sequence.length - 1);
        saved.spoken = Math.min(total, config.sequence.length);
        writeState(key, saved);
        say(config.sequence[index]);
        return;
      }
      say(pick(config.idle));
      return;
    }

    if (key === 'painter') {
      const sequence = config.sequence.length ? config.sequence : config.idle;
      const index = (Number(saved.sequence) || 0) % Math.max(1, sequence.length);
      // 顺序台词与普通台词交替：顺序台词循环回第一句，普通台词可重复。
      if (!saved.next || saved.next === 'sequence') {
        if (sequence.length) {
          say(sequence[index]);
          saved.sequence = (index + 1) % sequence.length;
          saved.next = 'idle';
          writeState(key, saved);
          return;
        }
      }
      say(pick(config.idle));
      saved.next = 'sequence';
      writeState(key, saved);
      return;
    }

    say(pick(config.idle));
  };

  let lastTrigger = 0;
  const trigger = (event) => {
    if (event.type === 'touchend') event.preventDefault();
    const now = Date.now();
    if (now - lastTrigger < 320) return;
    lastTrigger = now;
    speak();
  };
  element.addEventListener('click', trigger);
  element.addEventListener('touchend', trigger, { passive: false });
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      speak();
    }
  });
}
