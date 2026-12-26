'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { createSeed } = require('./seed');
const { DEFAULT_CHARACTER_LINES, normalizeCharacterLines } = require('./characters');
const { DEFAULT_APPEARANCE, normalizeAppearance } = require('./appearance');
const { POSITIONS, STANDINGS } = require('./roles');

const DB_FILE = path.join(config.dataDir, 'db.json');
const UPLOAD_DIR = path.join(config.dataDir, 'uploads');

function ensureDirs() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function defaultSettings() {
  return {
    ipWindowMinutes: 5,
    ipDistinctLimit: 3,
    ipAutoBan: false,
    moderatorInactiveDays: 30,
    autoPurgeUnstartedPending: false,
    unstartedPendingDays: 30,
    exemptAdminIpBan: true,
    reviewersCanReviewCheckins: true,
    registrationOpen: true,
    characterLines: JSON.parse(JSON.stringify(DEFAULT_CHARACTER_LINES)),
    appearance: { ...DEFAULT_APPEARANCE },
  };
}

function emptyDb() {
  return {
    meta: {
      version: 1,
      createdAt: new Date().toISOString(),
      demoSeed: false,
    },
    settings: defaultSettings(),
    users: [],
    posts: [],
    checkins: [],
    applications: [],
    comments: [],
    favorites: [],
    likes: [],
    follows: [],
    wishes: [],
    gifts: [],
    drawings: [],
    teachings: [],
    teachingComments: [],
    jobApplications: [],
    jobVotes: [],
    bestowals: [],
    executions: [],
    worshipMessages: [],
    ocs: [],
    moments: [],
    momentLikes: [],
    momentComments: [],
    lobbyMessages: [],
    ocLikes: [],
    ocFavorites: [],
    ocComments: [],
    announcements: [],
    reports: [],
    appeals: [],
    moderatorAppointments: [],
    blocks: [],
    tags: [],
    events: [],
    reviewerReviews: [],
    messages: [],
    notifications: [],
    audit: [],
    sessions: {},
    codes: {},
    counters: {
      u: 0,
      p: 0,
      c: 0,
      a: 0,
      n: 0,
      audit: 0,
      cm: 0,
      f: 0,
      lk: 0,
      fl: 0,
      w: 0,
      gf: 0,
      dr: 0,
      df: 0,
      dv: 0,
      tg: 0,
      tgc: 0,
      ja: 0,
      jv: 0,
      bw: 0,
      ex: 0,
      ws: 0,
      oc: 0,
      mo: 0,
      ml: 0,
      mc: 0,
      lm: 0,
      ol: 0,
      of: 0,
      om: 0,
      an: 0,
      rp: 0,
      b: 0,
      t: 0,
      ev: 0,
      rr: 0,
      msg: 0,
      ap: 0,
      ma: 0,
    },
  };
}

function normalizeDb(db) {
  const base = emptyDb();
  for (const key of Object.keys(base)) {
    if (db[key] == null) db[key] = base[key];
  }
  db.settings = { ...base.settings, ...(db.settings || {}) };
  db.settings.characterLines = normalizeCharacterLines(db.settings.characterLines);
  db.settings.appearance = normalizeAppearance(db.settings.appearance);
  for (const key of Object.keys(base.counters)) {
    if (!Number.isFinite(db.counters[key])) db.counters[key] = 0;
  }
  const usedUsernames = new Set();
  for (const user of db.users) {
    if (typeof user.allowMessages !== 'boolean') user.allowMessages = true;
    if (typeof user.hideWorks !== 'boolean') user.hideWorks = false;
    if (typeof user.pardoned !== 'boolean') user.pardoned = false;
    if (!Array.isArray(user.reviewHistory)) user.reviewHistory = [];
    if (!Array.isArray(user.nicknameHistory)) user.nicknameHistory = [];
    if (!Array.isArray(user.positions)) user.positions = [];
    user.positions = user.positions.filter((position) => POSITIONS.includes(position));
    // 旧版本把教师、审核员也存在 role 里；迁移到独立职位，地位保留为岛民。
    if (user.role === 'moderator' || user.role === 'teacher') {
      if (!user.positions.includes(user.role)) user.positions.push(user.role);
      user.role = 'member';
    }
    if (!STANDINGS.includes(user.role)) user.role = 'member';
    if (user.username) {
      user.username = String(user.username).toLowerCase();
      usedUsernames.add(user.username);
    }
  }
  for (const user of db.users) {
    if (user.username) continue;
    let base;
    if (user.role === 'admin') base = config.admin.username;
    else if (user.demo) base = `demo_${String(user.id).replace(/[^a-z0-9]/gi, '_')}`;
    else if (user.phone) base = `user_${user.phone.slice(-4)}`;
    else base = `user_${String(user.id).replace(/[^a-z0-9]/gi, '_')}`;
    base = base.toLowerCase().slice(0, 20) || 'islander';
    let candidate = base;
    let suffix = 1;
    while (usedUsernames.has(candidate) || candidate.length < 3) {
      candidate = `${base.slice(0, 16)}_${suffix}`;
      suffix += 1;
    }
    user.username = candidate;
    usedUsernames.add(candidate);
  }
  for (const post of db.posts) {
    if (!Array.isArray(post.reviewHistory)) post.reviewHistory = [];
  }
  for (const comment of db.comments) {
    if (comment.parentId == null) comment.parentId = null;
    if (!comment.status) comment.status = 'visible';
  }
  for (const checkin of db.checkins) {
    if (!checkin.medium) checkin.medium = '';
    if (!checkin.processImage) checkin.processImage = '';
  }
  // v1 的自由标签补齐为可浏览的标签记录。
  const knownTags = new Set(db.tags.map((tag) => String(tag.name).toLowerCase()));
  for (const post of db.posts) {
    for (const rawName of post.tags || []) {
      const name = String(rawName).trim().slice(0, 24);
      if (!name || knownTags.has(name.toLowerCase())) continue;
      db.tags.push({
        id: `t_${(db.counters.t = (db.counters.t || 0) + 1)}`,
        name,
        description: '',
        createdBy: null,
        createdAt: post.createdAt || new Date().toISOString(),
        demo: Boolean(post.demo),
      });
      knownTags.add(name.toLowerCase());
    }
  }
  if (!db.meta) db.meta = base.meta;
  if (!db.meta.schemaVersion) db.meta.schemaVersion = 2;
  return db;
}

class Store {
  constructor() {
    ensureDirs();
    this.db = this.#load();
    try {
      this.save();
    } catch (error) {
      // Railway Volume 满时仍允许服务启动，以便管理员下载数据备份或扩容。
      console.error('[store] 启动时保存失败，进入应急只读模式：', error.code || error.message);
    }
  }

  #load() {
    if (!fs.existsSync(DB_FILE)) {
      const db = emptyDb();
      createSeed(db, config);
      return normalizeDb(db);
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      return normalizeDb(parsed);
    } catch (error) {
      const backup = `${DB_FILE}.broken-${Date.now()}`;
      fs.copyFileSync(DB_FILE, backup);
      console.error(`[store] 数据库损坏，已备份到 ${backup}，将以空库启动。`, error);
      const db = emptyDb();
      createSeed(db, config);
      return normalizeDb(db);
    }
  }

  save() {
    const tmp = `${DB_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  }

  nextId(prefix) {
    if (!Object.prototype.hasOwnProperty.call(this.db.counters, prefix)) {
      this.db.counters[prefix] = 0;
    }
    this.db.counters[prefix] += 1;
    return `${prefix}_${this.db.counters[prefix]}`;
  }

  get uploadDir() {
    return UPLOAD_DIR;
  }

  get settings() {
    return this.db.settings;
  }

  userById(id) {
    return this.db.users.find((user) => user.id === id) || null;
  }

  userByUsername(username) {
    const needle = String(username || '').trim().toLowerCase();
    if (!needle) return null;
    return this.db.users.find((user) => String(user.username || '').toLowerCase() === needle) || null;
  }

  userByNickname(nickname) {
    const needle = String(nickname || '').trim().toLowerCase();
    if (!needle) return null;
    return (
      this.db.users.find(
        (user) => String(user.nickname || '').trim().toLowerCase() === needle,
      ) || null
    );
  }

  userByPhone(phone) {
    return this.db.users.find((user) => user.phone === phone) || null;
  }

  postById(id) {
    return this.db.posts.find((post) => post.id === id) || null;
  }

  checkinById(id) {
    return this.db.checkins.find((checkin) => checkin.id === id) || null;
  }

  applicationById(id) {
    return this.db.applications.find((application) => application.id === id) || null;
  }

  session(token) {
    return this.db.sessions[token] || null;
  }

  addNotification(userId, type, title, body, link = '') {
    if (!userId) return null;
    const notification = {
      id: this.nextId('n'),
      userId,
      type,
      title,
      body,
      link,
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    this.db.notifications.push(notification);
    if (this.db.notifications.length > 3000) {
      this.db.notifications.splice(0, this.db.notifications.length - 3000);
    }
    return notification;
  }

  audit(actor, action, targetType, targetId, detail, ip) {
    const entry = {
      id: this.nextId('audit'),
      actorId: actor ? actor.id : null,
      actorName: actor ? actor.nickname : '系统',
      action,
      targetType,
      targetId,
      detail: detail || '',
      ip: ip || '',
      createdAt: new Date().toISOString(),
    };
    this.db.audit.unshift(entry);
    if (this.db.audit.length > 2000) this.db.audit.length = 2000;
    return entry;
  }
}

let instance = null;

function getStore() {
  if (!instance) instance = new Store();
  return instance;
}

module.exports = { getStore, defaultSettings, DB_FILE, UPLOAD_DIR };
