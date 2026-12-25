import * as storage from './storageManager.js';
import { SEASONAL_EVENTS, isUsingDevBalancing } from '../data/balancingLoader.js';
import { VERSION } from '../version.js';
import { SAVE_GAME_CONFIG } from './saveGameConfig.js';
import { normalizeProfile } from './curriculum.js';
import { createAutomaticFolderBackupService } from './folderBackup.js';

const DB_NAME = 'kopfnuss-savegames';
const DB_STORE = 'savegames';
const DB_VERSION = 1;
const FALLBACK_KEY = 'kopfnuss_savegame_archive';
const COMPLETION_KEY = 'kopfnuss_completed_save_runs';
const RESTORE_LOG_KEY = 'kopfnuss_restore_log';
const REMINDER_KEY = 'kopfnuss_backup_reminder';

let writeQueue = Promise.resolve();
let restoreLock = false;
let lastSuccessfulSaveAt = null;
let cachedSaveGames = null;
let archiveStorageStatus = 'unknown';
const completionListeners = new Set();
let scheduledActionUpdate = null;
let actionUpdatePromise = null;
const automaticFolderBackup = createAutomaticFolderBackupService({
  getMode: mode,
  createPayload: saveGame => createBackupPayload({ currentSave: saveGame }),
  onBackupConfirmed: (date, saveGame) => markBackupExported(date, saveGame),
  onUnavailable: () => {}
});

function nowIso() {
  return new Date().toISOString();
}

function mode() {
  return isUsingDevBalancing() ? 'dev' : 'prod';
}

function modeKey(base) {
  return `${base}_${mode()}`;
}

function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function safeNumber(value, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER) {
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

function getEventIds() {
  const ids = new Set();
  const configuredEvents = Array.isArray(SEASONAL_EVENTS)
    ? SEASONAL_EVENTS
    : Object.values(SEASONAL_EVENTS || {});
  for (const event of configuredEvents) {
    if (typeof event?.id === 'string') ids.add(event.id);
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const prefix = isUsingDevBalancing() ? 'kopfnuss_dev_' : 'kopfnuss_';
      const match = key.match(new RegExp(`^${prefix}(?:seasonal_currency_|seasonal_tasks_|seasonal_backgrounds_|seasonal_last_purchasable_)(.+)$`));
      if (match?.[1]) ids.add(match[1]);
    }
  } catch (_) {}
  return [...ids];
}

export function collectSaveGameFields() {
  const today = storage.getTodayDate();
  const progress = storage.loadProgress();
  const streak = storage.loadStreak();
  const daily = storage.loadChallenges(today);
  const kopfnuss = storage.loadKopfnussChallenge(today);
  const zeit = storage.loadZeitChallenge(today);
  let lastChallengeType = null;
  if (Array.isArray(daily)) {
    const completed = daily.filter(challenge =>
      String(challenge?.state || '').includes('completed')
    );
    if (completed.length) lastChallengeType = completed[completed.length - 1]?.isSuperChallenge ? 'super' : 'standard';
  }
  if (kopfnuss?.state === 'completed') lastChallengeType = 'kopfnuss';
  if (zeit?.state === 'completed') lastChallengeType = 'zeit';
  const eventStates = {};
  for (const eventId of getEventIds()) {
    eventStates[eventId] = {
      currency: storage.loadSeasonalCurrency(eventId),
      taskCount: storage.loadSeasonalTaskCount(eventId),
      unlockedBackgrounds: storage.loadSeasonalUnlockedBackgrounds(eventId)
    };
  }

  const preview = {
    totalTasksCompleted: safeNumber(progress.totalTasksCompleted),
    totalChallengesCompleted: safeNumber(progress.totalChallengesCompleted),
    streak: safeNumber(streak.currentStreak),
    diamonds: safeNumber(storage.loadDiamonds()),
    date: today
  };

  return {
    progress: {
      totalTasksCompleted: safeNumber(progress.totalTasksCompleted),
      totalChallengesCompleted: safeNumber(progress.totalChallengesCompleted),
      lastPlayedDate: typeof progress.lastPlayedDate === 'string' ? progress.lastPlayedDate : null,
      tasksCompletedToday: safeNumber(progress.tasksCompletedToday)
    },
    dailyChallenges: daily,
    challengeDate: today,
    kopfnussChallenge: kopfnuss,
    zeitChallenge: zeit,
    streak: {
      currentStreak: safeNumber(streak.currentStreak),
      longestStreak: safeNumber(streak.longestStreak),
      lastActiveDate: typeof streak.lastActiveDate === 'string' ? streak.lastActiveDate : null,
      isFrozen: streak.isFrozen === true,
      lossReason: typeof streak.lossReason === 'string' ? streak.lossReason : null
    },
    diamonds: safeNumber(storage.loadDiamonds()),
    diamondsEarned: safeNumber(storage.loadDiamondsEarned()),
    streakStones: safeNumber(storage.loadStreakStones()),
    milestoneProgress: safeNumber(storage.loadMilestoneProgress()),
    unlockedPacks: storage.loadUnlockedPacks(),
    packTasksSinceUnlock: storage.loadPackTasksSinceUnlock(),
    unlockedBackgrounds: storage.loadUnlockedBackgrounds(),
    selectedBackground: storage.loadSelectedBackground(),
    learningProfile: storage.loadLearningProfile(),
    audioMuted: storage.loadAudioMutedSetting(),
    eventStates,
    lastChallengeType,
    preview
  };
}

export function createSaveGameSnapshot(existing = null) {
  const fields = collectSaveGameFields();
  const now = nowIso();
  return {
    id: existing?.id || randomId(),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    appVersion: VERSION.string,
    schemaVersion: SAVE_GAME_CONFIG.saveGameSchemaVersion,
    mode: mode(),
    ...fields,
    lastChallengeType: existing?.lastChallengeType || fields.lastChallengeType
  };
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
    request.onsuccess = () => resolve(request.result);
  });
}

function fallbackKey() {
  return `${FALLBACK_KEY}_${mode()}`;
}

function readFallback() {
  try {
    const value = JSON.parse(localStorage.getItem(fallbackKey()) || '[]');
    archiveStorageStatus = 'fallback';
    return Array.isArray(value) ? value : [];
  } catch (_) {
    archiveStorageStatus = 'error';
    return [];
  }
}

function writeFallback(entries) {
  try {
    localStorage.setItem(fallbackKey(), JSON.stringify(entries));
    archiveStorageStatus = 'fallback';
    return true;
  } catch (error) {
    archiveStorageStatus = 'error';
    return false;
  }
}

async function readArchive() {
  try {
    const db = await openDatabase();
    archiveStorageStatus = 'indexeddb';
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).getAll();
      req.onsuccess = () => resolve((req.result || []).filter(entry => entry?.mode === mode()));
      req.onerror = () => reject(req.error || new Error('Archive read failed'));
    });
  } catch (_) {
    return readFallback();
  }
}

async function writeArchive(entries) {
  let db;
  try {
    db = await openDatabase();
  } catch (_) {
    const saved = writeFallback(entries);
    if (saved) cachedSaveGames = entries.filter(entry => entry?.mode === mode());
    return saved;
  }

  archiveStorageStatus = 'indexeddb';
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Archive transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('Archive transaction aborted'));
      const store = tx.objectStore(DB_STORE);

      const keepIds = new Set(entries.map(entry => entry.id));
      const getAll = store.getAll();
      getAll.onsuccess = () => {
        for (const existing of (getAll.result || [])) {
          if (existing?.mode === mode() && !keepIds.has(existing.id)) store.delete(existing.id);
        }
        for (const entry of entries) store.put(entry);
      };
    });
    cachedSaveGames = entries.filter(entry => entry?.mode === mode());
    return true;
  } catch (_) {
    return false;
  } finally {
    db.close();
  }
}

function enqueueWrite(task) {
  const run = writeQueue.catch(() => undefined).then(task);
  writeQueue = run.catch(() => undefined);
  return run;
}

export function createAutoSave(lastChallengeType = null) {
  return enqueueWrite(async () => {
    try {
      if (restoreLock) return { success: false, reason: 'restore-in-progress' };
      const snapshot = createSaveGameSnapshot();
      if (lastChallengeType) snapshot.lastChallengeType = lastChallengeType;
      snapshot.preview = collectSaveGameFields().preview;
      const archive = await readArchive();
      const existingIds = new Set(archive.map(entry => entry.id));
      if (existingIds.has(snapshot.id)) snapshot.id = randomId();
      const next = [snapshot, ...archive].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
        .slice(0, SAVE_GAME_CONFIG.localLimit);
      if (!await writeArchive(next)) return { success: false, reason: 'write-failed' };
      lastSuccessfulSaveAt = nowIso();
      return { success: true, saveGame: snapshot };
    } catch (error) {
      return { success: false, reason: 'write-failed', error: error?.message };
    }
  });
}

export function updateLatestSave(updates = {}) {
  return enqueueWrite(async () => {
    if (restoreLock) return { success: false, reason: 'restore-in-progress' };
    try {
      const archive = await readArchive();
      if (!archive.length) return { success: false, reason: 'empty-archive' };
      const latest = [...archive].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
      const snapshot = createSaveGameSnapshot(latest);
      Object.assign(snapshot, updates);
      snapshot.updatedAt = nowIso();
      const next = [snapshot, ...archive.filter(entry => entry.id !== latest.id)]
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
        .slice(0, SAVE_GAME_CONFIG.localLimit);
      if (!await writeArchive(next)) return { success: false, reason: 'write-failed' };
      lastSuccessfulSaveAt = nowIso();
      return { success: true, saveGame: snapshot };
    } catch (_) {
      return { success: false, reason: 'write-failed' };
    }
  });
}

export async function getSaveGames() {
  const entries = await readArchive();
  const saves = entries.filter(entry => entry && typeof entry.id === 'string' && entry.mode === mode() && validateSaveGame(entry).valid)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, SAVE_GAME_CONFIG.localLimit);
  cachedSaveGames = saves;
  return saves;
}

export async function getLatestSaveGame() {
  const entries = await getSaveGames();
  return entries[0] || null;
}

export function getSaveGameArchiveStatus() {
  return archiveStorageStatus;
}

export function getLastSuccessfulSaveTime() {
  return lastSuccessfulSaveAt;
}

export function isAutomaticFolderBackupSupported() {
  return automaticFolderBackup.isSupported();
}

export function getAutomaticFolderBackupStatus() {
  return automaticFolderBackup.getStatus();
}

export function connectAutomaticFolderBackup() {
  return automaticFolderBackup.connect();
}

export function reconnectAutomaticFolderBackup() {
  return automaticFolderBackup.reconnect();
}

export function disconnectAutomaticFolderBackup() {
  return automaticFolderBackup.disconnect();
}

function readReminderState() {
  try {
    return JSON.parse(localStorage.getItem(modeKey(REMINDER_KEY)) || '{}') || {};
  } catch (_) {
    return {};
  }
}

function writeReminderState(state) {
  try {
    localStorage.setItem(modeKey(REMINDER_KEY), JSON.stringify(state));
    return true;
  } catch (_) {
    return false;
  }
}

function reminderProgressFingerprint(savedGame = null) {
  const fields = savedGame || collectSaveGameFields();
  return JSON.stringify({
    progress: fields.progress,
    streak: fields.streak,
    diamonds: fields.diamonds,
    diamondsEarned: fields.diamondsEarned,
    streakStones: fields.streakStones,
    milestoneProgress: fields.milestoneProgress,
    unlockedPacks: fields.unlockedPacks,
    packTasksSinceUnlock: fields.packTasksSinceUnlock,
    unlockedBackgrounds: fields.unlockedBackgrounds,
    selectedBackground: fields.selectedBackground,
    learningProfile: fields.learningProfile,
    eventStates: fields.eventStates
  });
}

export function getBackupReminderSettings() {
  const state = readReminderState();
  return {
    enabled: state.enabled !== false && SAVE_GAME_CONFIG.remindersEnabled,
    lastExportAt: isIsoDate(state.lastExportAt) ? state.lastExportAt : null
  };
}

export function setBackupRemindersEnabled(enabled) {
  const state = readReminderState();
  state.enabled = enabled === true;
  return writeReminderState(state);
}

export function getLastExternalExportAt() {
  return getBackupReminderSettings().lastExportAt;
}

export function markBackupExported(date = new Date(), savedGame = null) {
  const state = readReminderState();
  const timestamp = date instanceof Date ? date.toISOString() : new Date(date).toISOString();
  if (!state.lastExportAt || Date.parse(timestamp) >= Date.parse(state.lastExportAt)) {
    state.lastExportAt = timestamp;
    state.exportedProgress = reminderProgressFingerprint(savedGame);
    state.postponedUntil = null;
    state.importedUntil = null;
  }
  return writeReminderState(state);
}

export function postponeBackupReminder(date = new Date()) {
  const state = readReminderState();
  const timestamp = date instanceof Date ? date.toISOString() : new Date(date).toISOString();
  state.postponedUntil = new Date(Date.parse(timestamp) + SAVE_GAME_CONFIG.reminderIntervalDays * 86400000).toISOString();
  return writeReminderState(state);
}

export function shouldShowBackupReminder(date = new Date()) {
  const state = readReminderState();
  if (state.enabled === false || !SAVE_GAME_CONFIG.remindersEnabled) return false;
  if (typeof state.importedUntil === 'string' && Date.parse(state.importedUntil) > date.getTime()) return false;
  if (safeNumber(storage.loadProgress()?.totalTasksCompleted) < SAVE_GAME_CONFIG.firstReminderAtTasks) return false;

  const currentProgress = reminderProgressFingerprint();
  if (state.lastExportAt && currentProgress === state.exportedProgress) return false;

  const intervalStart = Math.max(
    state.lastExportAt ? Date.parse(state.lastExportAt) : 0,
    state.postponedUntil ? Date.parse(state.postponedUntil) - SAVE_GAME_CONFIG.reminderIntervalDays * 86400000 : 0
  );
  if (state.lastExportAt || state.postponedUntil) {
    if (date.getTime() < intervalStart + SAVE_GAME_CONFIG.reminderIntervalDays * 86400000) return false;
  }
  return true;
}

export function markBackupImported(date = new Date()) {
  const state = readReminderState();
  const timestamp = date instanceof Date ? date.toISOString() : new Date(date).toISOString();
  state.importedUntil = new Date(Date.parse(timestamp) + SAVE_GAME_CONFIG.reminderIntervalDays * 86400000).toISOString();
  state.postponedUntil = null;
  return writeReminderState(state);
}

export async function clearSaveGameData() {
  restoreLock = true;
  try {
    await writeQueue.catch(() => undefined);
    if (!await automaticFolderBackup.disconnect()) return false;
    if (typeof indexedDB !== 'undefined') {
      try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite');
        const store = tx.objectStore(DB_STORE);
        const request = store.getAll();
        request.onsuccess = () => {
          for (const entry of request.result || []) {
            if (entry?.mode === mode()) store.delete(entry.id);
          }
        };
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error('Archive reset failed'));
        tx.onabort = () => reject(tx.error || new Error('Archive reset aborted'));
      });
      db.close();
      } catch (_) {
        return false;
      }
    }
    try {
      localStorage.removeItem(fallbackKey());
      localStorage.removeItem(modeKey(COMPLETION_KEY));
      localStorage.removeItem(modeKey(RESTORE_LOG_KEY));
      localStorage.removeItem(modeKey(REMINDER_KEY));
      localStorage.removeItem(modeKey(`${FALLBACK_KEY}_initial`));
    } catch (_) {
      return false;
    }
    lastSuccessfulSaveAt = null;
    cachedSaveGames = null;
    return true;
  } finally {
    restoreLock = false;
  }
}

export function hasValidCurrentProgress() {
  try {
    const raw = localStorage.getItem(storage.STORAGE_KEYS.PROGRESS);
    if (raw === null) return false;
    const progress = JSON.parse(raw);
    return isPlainObject(progress) &&
      Number.isInteger(progress.totalTasksCompleted) && progress.totalTasksCompleted >= 0 &&
      Number.isInteger(progress.totalChallengesCompleted) && progress.totalChallengesCompleted >= 0;
  } catch (_) {
    return false;
  }
}

export function updateLatestSaveForAction(actionName) {
  if (!actionUpdatePromise) {
    actionUpdatePromise = new Promise(resolve => {
      scheduledActionUpdate = () => {
        const promise = updateLatestSave();
        promise.then(resolve).finally(() => {
          scheduledActionUpdate = null;
          actionUpdatePromise = null;
        });
      };
      queueMicrotask(scheduledActionUpdate);
    });
  }
  return actionUpdatePromise;
}

export function recordCompletionSnapshot(completion) {
  const type = String(completion?.type || 'unknown');
  const date = storage.getTodayDate();
  const runId = String(completion?.runId || `${type}-${date}`);
  const stableId = `${type}:${runId}`;
  let completed = {};
  try {
    completed = JSON.parse(localStorage.getItem(modeKey(COMPLETION_KEY)) || '{}') || {};
  } catch (_) {}
  if (completed[stableId]) return Promise.resolve({ success: true, duplicate: true });
  const promise = createAutoSave(type).then(result => {
    if (result.success) {
      completed[stableId] = nowIso();
      try { localStorage.setItem(modeKey(COMPLETION_KEY), JSON.stringify(completed)); } catch (_) {}
      for (const listener of completionListeners) listener({ type, runId });
      automaticFolderBackup.write(result.saveGame).catch(() => undefined);
    }
    return result;
  });
  return promise;
}

export function addCompletionNotificationListener(listener) {
  if (typeof listener === 'function') completionListeners.add(listener);
  return () => completionListeners.delete(listener);
}

function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateStringArray(value) {
  return Array.isArray(value) && value.every(item => typeof item === 'string' && /^[\w-]{1,100}$/.test(item));
}

function validChallengeTask(task) {
  return isPlainObject(task) &&
    typeof task.question === 'string' &&
    task.question.length <= 300 &&
    !/[<>]/.test(task.question) &&
    Number.isSafeInteger(task.answer) &&
    isPlainObject(task.metadata) &&
    typeof task.metadata.operation === 'string' &&
    /^[\w-]{1,80}$/.test(task.metadata.operation) &&
    (task.metadata.operands === undefined ||
      (Array.isArray(task.metadata.operands) && task.metadata.operands.length <= 4 &&
        task.metadata.operands.every(Number.isSafeInteger))) &&
    (task.metadata.digitArray === undefined ||
      (Array.isArray(task.metadata.digitArray) && task.metadata.digitArray.length === 4 &&
        task.metadata.digitArray.every(value => Number.isInteger(value) && value >= 0 && value <= 9))) &&
    (task.metadata.isKopfnuss === undefined || typeof task.metadata.isKopfnuss === 'boolean') &&
    (task.metadata.mixedMode === undefined || typeof task.metadata.mixedMode === 'boolean') &&
    (task.metadata.placeValueInput === undefined || typeof task.metadata.placeValueInput === 'boolean');
}

function validChallengeRecord(challenge) {
  if (!isPlainObject(challenge) || !Array.isArray(challenge.tasks) ||
      challenge.tasks.length > 100 || !challenge.tasks.every(validChallengeTask)) return false;
  if (typeof challenge.state !== 'string' ||
      !/^(locked|available|in_progress|completed|failed|super_locked|super_available|super_in_progress|super_completed|super_failed|not_spawned)$/.test(challenge.state)) return false;
  if (!Number.isInteger(challenge.errors) || challenge.errors < 0 ||
      !Number.isInteger(challenge.currentTaskIndex) || challenge.currentTaskIndex < 0 ||
      challenge.currentTaskIndex > challenge.tasks.length) return false;
  if (challenge.startedAt !== null && !isIsoDate(challenge.startedAt)) return false;
  if (challenge.completedAt !== null && !isIsoDate(challenge.completedAt)) return false;
  if (challenge.isSuperChallenge !== undefined && typeof challenge.isSuperChallenge !== 'boolean') return false;
  for (const name of ['id', 'type', 'name', 'icon', 'difficulty', 'profileKey', 'result', 'superChallengeResult']) {
    if (challenge[name] !== undefined && challenge[name] !== null &&
        (typeof challenge[name] !== 'string' || challenge[name].length > 200 || /[<>]/.test(challenge[name]))) return false;
  }
  if (challenge.timeRemaining !== undefined && challenge.timeRemaining !== null &&
      (!Number.isFinite(challenge.timeRemaining) || challenge.timeRemaining < 0 || challenge.timeRemaining > 86400)) return false;
  if (challenge.spawned !== undefined && typeof challenge.spawned !== 'boolean') return false;
  return true;
}

function sanitizeChallenge(task) {
  const metadata = {};
  for (const key of ['operation', 'operands', 'digitArray', 'isKopfnuss', 'mixedMode', 'placeValueInput']) {
    if (task.metadata[key] !== undefined) metadata[key] = task.metadata[key];
  }
  return { question: task.question, answer: task.answer, metadata };
}

function sanitizeChallengeRecord(challenge) {
  if (!challenge) return null;
  const allowed = [
    'id', 'type', 'name', 'icon', 'difficulty', 'profileKey', 'tasks', 'state',
    'errors', 'currentTaskIndex', 'completedAt', 'startedAt', 'isSuperChallenge',
    'superChallengeResult', 'result', 'spawned', 'timeRemaining'
  ];
  const clean = {};
  for (const key of allowed) if (challenge[key] !== undefined) clean[key] = challenge[key];
  clean.tasks = challenge.tasks.map(sanitizeChallenge);
  return clean;
}

export function validateSaveGame(input) {
  if (!isPlainObject(input)) return { valid: false, errors: ['Save game must be an object'] };
  const errors = [];
  if (typeof input.id !== 'string' || !/^[\w-]{1,200}$/.test(input.id)) errors.push('Invalid id');
  if (!isIsoDate(input.createdAt)) errors.push('Invalid createdAt');
  if (!isIsoDate(input.updatedAt)) errors.push('Invalid updatedAt');
  if (typeof input.appVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(input.appVersion)) errors.push('Invalid appVersion');
  if (input.schemaVersion !== 1) errors.push('Unsupported or invalid schemaVersion');
  if (!['prod', 'dev'].includes(input.mode)) errors.push('Invalid mode');
  if (!isPlainObject(input.progress)) errors.push('Invalid progress');
  if (!isPlainObject(input.streak)) errors.push('Invalid streak');
  if (isPlainObject(input.progress)) {
    for (const key of ['totalTasksCompleted', 'totalChallengesCompleted', 'tasksCompletedToday']) {
      if (!Number.isSafeInteger(input.progress[key]) || input.progress[key] < 0) errors.push(`Invalid progress.${key}`);
    }
    if (input.progress.lastPlayedDate !== null &&
        (typeof input.progress.lastPlayedDate !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(input.progress.lastPlayedDate) ||
          Number.isNaN(Date.parse(input.progress.lastPlayedDate)))) errors.push('Invalid progress.lastPlayedDate');
  }
  if (isPlainObject(input.streak)) {
    for (const key of ['currentStreak', 'longestStreak']) {
      if (!Number.isSafeInteger(input.streak[key]) || input.streak[key] < 0) errors.push(`Invalid streak.${key}`);
    }
    if (typeof input.streak.isFrozen !== 'boolean') errors.push('Invalid streak.isFrozen');
    if (input.streak.lastActiveDate !== null &&
        (typeof input.streak.lastActiveDate !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(input.streak.lastActiveDate) ||
          Number.isNaN(Date.parse(input.streak.lastActiveDate)))) errors.push('Invalid streak.lastActiveDate');
    if (input.streak.lossReason !== null &&
        !['frozen', 'expired_restorable', 'expired_permanent'].includes(input.streak.lossReason)) errors.push('Invalid streak.lossReason');
  }
  if (input.dailyChallenges !== null &&
      (!Array.isArray(input.dailyChallenges) || input.dailyChallenges.length > 20 ||
        !input.dailyChallenges.every(validChallengeRecord))) errors.push('Invalid dailyChallenges');
  if (Array.isArray(input.dailyChallenges) &&
      new Set(input.dailyChallenges.map(challenge => challenge.id).filter(Boolean)).size !==
        input.dailyChallenges.map(challenge => challenge.id).filter(Boolean).length) errors.push('Duplicate challenge id');
  for (const key of ['kopfnussChallenge', 'zeitChallenge']) {
    if (input[key] !== null && !validChallengeRecord(input[key])) errors.push(`Invalid ${key}`);
  }
  if (typeof input.challengeDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.challengeDate) ||
      Number.isNaN(Date.parse(input.challengeDate))) errors.push('Invalid challengeDate');
  if (!Number.isSafeInteger(input.diamonds) || input.diamonds < 0) errors.push('Invalid diamonds');
  if (!Number.isSafeInteger(input.diamondsEarned) || input.diamondsEarned < 0) errors.push('Invalid diamondsEarned');
  if (!Number.isSafeInteger(input.streakStones) || input.streakStones < 0) errors.push('Invalid streakStones');
  if (!Number.isSafeInteger(input.milestoneProgress) || input.milestoneProgress < 0) errors.push('Invalid milestoneProgress');
  if (!validateStringArray(input.unlockedPacks)) errors.push('Invalid unlockedPacks');
  if (!validateStringArray(input.unlockedBackgrounds)) errors.push('Invalid unlockedBackgrounds');
  if (!isPlainObject(input.packTasksSinceUnlock) ||
      Object.values(input.packTasksSinceUnlock).some(value => !Number.isInteger(value) || value < 0)) errors.push('Invalid packTasksSinceUnlock');
  if (typeof input.selectedBackground !== 'string') errors.push('Invalid selectedBackground');
  if (typeof input.selectedBackground === 'string' && !/^[\w-]{1,100}$/.test(input.selectedBackground)) errors.push('Invalid selectedBackground');
  if (typeof input.selectedBackground === 'string' &&
      !input.unlockedBackgrounds?.includes(input.selectedBackground) &&
      !Object.values(input.eventStates || {}).some(event => event.unlockedBackgrounds?.includes(input.selectedBackground))) {
    errors.push('Selected background is not unlocked');
  }
  if (input.learningProfile !== null) {
    const profile = normalizeProfile(input.learningProfile);
    if (!profile || JSON.stringify(profile) !== JSON.stringify(input.learningProfile)) errors.push('Invalid learningProfile');
  }
  if (typeof input.audioMuted !== 'boolean') errors.push('Invalid audioMuted');
  if (!isPlainObject(input.eventStates)) errors.push('Invalid eventStates');
  for (const [eventId, state] of Object.entries(input.eventStates)) {
    if (typeof eventId !== 'string' || !/^[\w-]{1,100}$/.test(eventId) || !isPlainObject(state)) {
      errors.push('Invalid event state');
      continue;
    }
    if (!Number.isSafeInteger(state.currency) || state.currency < 0) errors.push(`Invalid currency for ${eventId}`);
    if (!Number.isSafeInteger(state.taskCount) || state.taskCount < 0) errors.push(`Invalid taskCount for ${eventId}`);
    if (!validateStringArray(state.unlockedBackgrounds)) errors.push(`Invalid unlockedBackgrounds for ${eventId}`);
  }
  if (input.lastChallengeType !== null &&
      !['standard', 'super', 'kopfnuss', 'zeit'].includes(input.lastChallengeType)) errors.push('Invalid lastChallengeType');
  if (errors.length) return { valid: false, errors };
  return { valid: true, saveGame: input };
}

export function migrateSaveGame(input) {
  if (!isPlainObject(input)) return { success: false, reason: 'invalid-object' };
  if (input.schemaVersion === 1 || input.saveGameSchemaVersion === 1) {
    const copy = JSON.parse(JSON.stringify(input));
    if (!copy.schemaVersion) copy.schemaVersion = 1;
    const validation = validateSaveGame(copy);
    if (!validation.valid) return { success: false, reason: 'invalid-save', errors: validation.errors };
    const allowedRootFields = new Set([
      'id', 'createdAt', 'updatedAt', 'appVersion', 'schemaVersion', 'mode',
      'progress', 'dailyChallenges', 'challengeDate', 'kopfnussChallenge',
      'zeitChallenge', 'streak', 'diamonds', 'diamondsEarned', 'streakStones',
      'milestoneProgress', 'unlockedPacks', 'packTasksSinceUnlock',
      'unlockedBackgrounds', 'selectedBackground', 'learningProfile',
      'audioMuted', 'eventStates', 'lastChallengeType', 'preview'
    ]);
    for (const key of Object.keys(copy)) if (!allowedRootFields.has(key)) delete copy[key];
    const defaults = collectSaveGameFields();
    copy.progress = isPlainObject(copy.progress) ? copy.progress : defaults.progress;
    copy.progress = {
      totalTasksCompleted: copy.progress.totalTasksCompleted,
      totalChallengesCompleted: copy.progress.totalChallengesCompleted,
      lastPlayedDate: copy.progress.lastPlayedDate,
      tasksCompletedToday: copy.progress.tasksCompletedToday
    };
    copy.dailyChallenges = copy.dailyChallenges == null ? null : copy.dailyChallenges;
    if (Array.isArray(copy.dailyChallenges)) copy.dailyChallenges = copy.dailyChallenges.map(sanitizeChallengeRecord);
    copy.challengeDate = typeof copy.challengeDate === 'string' ? copy.challengeDate : storage.getTodayDate();
    copy.kopfnussChallenge = copy.kopfnussChallenge ?? null;
    if (copy.kopfnussChallenge) copy.kopfnussChallenge = sanitizeChallengeRecord(copy.kopfnussChallenge);
    copy.zeitChallenge = copy.zeitChallenge ?? null;
    if (copy.zeitChallenge) copy.zeitChallenge = sanitizeChallengeRecord(copy.zeitChallenge);
    copy.streak = isPlainObject(copy.streak) ? copy.streak : defaults.streak;
    copy.streak = {
      currentStreak: copy.streak.currentStreak,
      longestStreak: copy.streak.longestStreak,
      lastActiveDate: copy.streak.lastActiveDate,
      isFrozen: copy.streak.isFrozen,
      lossReason: copy.streak.lossReason
    };
    copy.diamonds = safeNumber(copy.diamonds);
    copy.diamondsEarned = safeNumber(copy.diamondsEarned);
    copy.streakStones = safeNumber(copy.streakStones);
    copy.milestoneProgress = safeNumber(copy.milestoneProgress);
    copy.unlockedPacks = validateStringArray(copy.unlockedPacks) ? copy.unlockedPacks : [];
    copy.packTasksSinceUnlock = isPlainObject(copy.packTasksSinceUnlock) ? copy.packTasksSinceUnlock : {};
    copy.packTasksSinceUnlock = Object.fromEntries(Object.entries(copy.packTasksSinceUnlock));
    copy.unlockedBackgrounds = validateStringArray(copy.unlockedBackgrounds) ? copy.unlockedBackgrounds : ['default'];
    copy.selectedBackground = typeof copy.selectedBackground === 'string' ? copy.selectedBackground : 'default';
    copy.learningProfile = isPlainObject(copy.learningProfile) ? copy.learningProfile : null;
    copy.audioMuted = copy.audioMuted === true;
    copy.eventStates = isPlainObject(copy.eventStates) ? copy.eventStates : {};
    copy.eventStates = Object.fromEntries(Object.entries(copy.eventStates).map(([eventId, state]) => [
      eventId,
      {
        currency: state.currency,
        taskCount: state.taskCount,
        unlockedBackgrounds: state.unlockedBackgrounds
      }
    ]));
    copy.preview = isPlainObject(copy.preview) ? copy.preview : defaults.preview;
    copy.lastChallengeType = typeof copy.lastChallengeType === 'string' ? copy.lastChallengeType : null;
    if (typeof copy.appVersion !== 'string') copy.appVersion = VERSION.string;
    if (!isIsoDate(copy.createdAt)) copy.createdAt = nowIso();
    if (!isIsoDate(copy.updatedAt)) copy.updatedAt = nowIso();
    if (!['prod', 'dev'].includes(copy.mode)) copy.mode = mode();
    if (typeof copy.id !== 'string') copy.id = randomId();
    return { success: true, saveGame: copy };
  }
  if (typeof input.schemaVersion === 'number' && input.schemaVersion > 1) {
    return { success: false, reason: 'newer-version' };
  }
  if (typeof input.saveGameSchemaVersion === 'number' && input.saveGameSchemaVersion > 1) {
    return { success: false, reason: 'newer-version' };
  }
  return { success: false, reason: 'unknown-format' };
}

export function previewSaveGame(saveGame) {
  const progress = isPlainObject(saveGame?.progress) ? saveGame.progress : {};
  const streak = isPlainObject(saveGame?.streak) ? saveGame.streak : {};
  return {
    id: saveGame.id,
    createdAt: saveGame.createdAt,
    updatedAt: saveGame.updatedAt,
    appVersion: saveGame.appVersion,
    totalTasksCompleted: safeNumber(progress.totalTasksCompleted),
    totalChallengesCompleted: safeNumber(progress.totalChallengesCompleted),
    streak: safeNumber(streak.currentStreak),
    diamonds: safeNumber(saveGame.diamonds),
    selectedBackground: typeof saveGame.selectedBackground === 'string' ? saveGame.selectedBackground : 'default',
    unlockedBackgrounds: Array.isArray(saveGame.unlockedBackgrounds) ? saveGame.unlockedBackgrounds : [],
    learningProfile: isPlainObject(saveGame.learningProfile) ? saveGame.learningProfile : null
  };
}

export async function createBackupPayload({ archiveEntries = null, currentSave = null } = {}) {
  const selectedSave = currentSave || createSaveGameSnapshot();
  const archive = Array.isArray(archiveEntries)
    ? archiveEntries
    : cachedSaveGames || await getSaveGames();
  const unique = new Map();
  for (const entry of archive) {
    const key = JSON.stringify(Object.fromEntries(Object.entries(entry).filter(([name]) =>
      !['id', 'createdAt', 'updatedAt', 'preview'].includes(name)
    )));
    if (!unique.has(key)) unique.set(key, entry);
  }
  const currentKey = JSON.stringify(Object.fromEntries(Object.entries(selectedSave).filter(([name]) =>
    !['id', 'createdAt', 'updatedAt', 'preview'].includes(name)
  )));
  if (unique.has(currentKey)) unique.delete(currentKey);
  const saves = [selectedSave, ...unique.values()].slice(0, SAVE_GAME_CONFIG.externalLimit);

  const payload = {
    format: 'kopfnuss-savegame-backup',
    formatVersion: SAVE_GAME_CONFIG.backupSchemaVersion,
    appVersion: VERSION.string,
    exportedAt: nowIso(),
    selectedSaveId: selectedSave.id,
    saves
  };
  return payload;
}

export async function exportBackup({ archiveEntries = null } = {}) {
  const payload = await createBackupPayload({ archiveEntries });
  const json = JSON.stringify(payload);
  const blob = new Blob([json], { type: 'application/json' });
  const date = payload.exportedAt.slice(0, 10);
  const time = payload.exportedAt.slice(11, 16).replace(':', '-');
  const filename = `Kopfnuss_Backup_${date}_${time}.json`;

  if (typeof document === 'undefined') return { status: 'failed', reason: 'no-browser', payload };
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  try {
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    URL.revokeObjectURL(url);
    return { status: 'failed', reason: 'download-failed', payload };
  }

  let shared = false;
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) shared = await navigator.share({ files: [file] });
    } catch (_) {}
  }
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { status: 'download-started', filename, shared: !!shared, payload };
}

export async function importBackup(file) {
  if (!file || typeof file.size !== 'number') return { success: false, reason: 'invalid-file' };
  if (file.size > SAVE_GAME_CONFIG.maxImportBytes) return { success: false, reason: 'file-too-large' };
  let text;
  try {
    text = await file.text();
  } catch (_) {
    return { success: false, reason: 'read-failed' };
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (_) {
    return { success: false, reason: 'invalid-json' };
  }
  if (!isPlainObject(payload) || payload.format !== 'kopfnuss-savegame-backup') {
    return { success: false, reason: 'invalid-format' };
  }
  if (payload.formatVersion !== SAVE_GAME_CONFIG.backupSchemaVersion) {
    return { success: false, reason: payload.formatVersion > SAVE_GAME_CONFIG.backupSchemaVersion ? 'newer-format' : 'unsupported-format' };
  }
  if (typeof payload.appVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(payload.appVersion) ||
      !isIsoDate(payload.exportedAt) || typeof payload.selectedSaveId !== 'string') {
    return { success: false, reason: 'invalid-format' };
  }
  if (!Array.isArray(payload.saves) || payload.saves.length < 1 || payload.saves.length > SAVE_GAME_CONFIG.externalLimit) {
    return { success: false, reason: 'invalid-save-count' };
  }
  const migrated = [];
  for (const raw of payload.saves) {
    const result = migrateSaveGame(raw);
    if (!result.success) return { success: false, reason: result.reason };
    const validated = validateSaveGame(result.saveGame);
    if (!validated.valid) return { success: false, reason: 'invalid-save', errors: validated.errors };
    migrated.push(validated.saveGame);
  }
  const ids = migrated.map(saveGame => saveGame.id);
  if (new Set(ids).size !== ids.length || !ids.includes(payload.selectedSaveId)) {
    return { success: false, reason: 'invalid-save-reference' };
  }
  return {
    success: true,
    selectedSaveId: typeof payload.selectedSaveId === 'string' ? payload.selectedSaveId : null,
    saves: migrated.map(saveGame => ({
      saveGame,
      isCurrentExport: saveGame.id === payload.selectedSaveId,
      preview: previewSaveGame(saveGame)
    })).sort((a, b) => (b.saveGame.updatedAt || '').localeCompare(a.saveGame.updatedAt || ''))
  };
}

function writeAllowedGameFields(saveGame) {
  const game = saveGame;
  const writes = [];
  writes.push(storage.saveProgress(game.progress));
  const today = storage.getTodayDate();
  if (game.challengeDate === today) {
    if (Array.isArray(game.dailyChallenges)) writes.push(storage.saveChallenges(game.dailyChallenges, today));
    else writes.push(storage.removeChallenges(today));
    if (game.kopfnussChallenge) writes.push(storage.saveKopfnussChallenge(game.kopfnussChallenge, today));
    else writes.push(storage.removeKopfnussChallenge(today));
    if (game.zeitChallenge) writes.push(storage.saveZeitChallenge(game.zeitChallenge, today));
    else writes.push(storage.removeZeitChallenge(today));
  } else {
    writes.push(storage.removeChallenges(today));
    writes.push(storage.removeKopfnussChallenge(today));
    writes.push(storage.removeZeitChallenge(today));
  }
  writes.push(storage.saveStreak(game.streak));
  writes.push(storage.saveDiamonds(game.diamonds));
  writes.push(storage.saveDiamondsEarned(game.diamondsEarned));
  writes.push(storage.saveStreakStones(game.streakStones));
  writes.push(storage.saveMilestoneProgress(game.milestoneProgress));
  writes.push(storage.saveUnlockedPacks(game.unlockedPacks));
  writes.push(storage.savePackTasksSinceUnlock(game.packTasksSinceUnlock));
  writes.push(storage.saveUnlockedBackgrounds(game.unlockedBackgrounds));
  writes.push(storage.saveSelectedBackground(game.selectedBackground));
  writes.push(storage.saveLearningProfile(game.learningProfile));
  writes.push(storage.saveAudioMutedSetting(game.audioMuted));
  for (const [eventId, state] of Object.entries(game.eventStates || {})) {
    writes.push(storage.saveSeasonalCurrency(eventId, state.currency));
    writes.push(storage.saveSeasonalTaskCount(eventId, state.taskCount));
    writes.push(storage.saveSeasonalUnlockedBackgrounds(eventId, state.unlockedBackgrounds));
  }
  return writes.every(Boolean);
}

export async function restoreSaveGame(saveGame, { fromExternal = false } = {}) {
  const validation = validateSaveGame(saveGame);
  if (!validation.valid) return { success: false, reason: 'invalid-save', errors: validation.errors };
  if (restoreLock) return { success: false, reason: 'restore-in-progress' };
  restoreLock = true;
  try {
    await writeQueue.catch(() => undefined);
    const current = createSaveGameSnapshot();
    const archive = await readArchive();
    const safetyEntry = createSaveGameSnapshot();
    const safetyArchive = [safetyEntry, ...archive.filter(entry => entry.id !== safetyEntry.id)]
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      .slice(0, SAVE_GAME_CONFIG.localLimit);
    const safetyWritten = await writeArchive(safetyArchive);
    const currentResult = safetyWritten ? { success: true, saveGame: safetyEntry } : { success: false };
    if (!currentResult.success) return { success: false, reason: 'safety-backup-failed' };

    try {
      localStorage.setItem(modeKey(RESTORE_LOG_KEY), JSON.stringify({
        state: 'applying',
        startedAt: nowIso(),
        safetySaveId: currentResult.saveGame.id
      }));
    } catch (_) {}

    try {
      if (!writeAllowedGameFields(saveGame)) {
        writeAllowedGameFields(current);
        return { success: false, reason: 'write-failed' };
      }
    } catch (_) {
      writeAllowedGameFields(current);
      return { success: false, reason: 'write-failed' };
    }
    if (fromExternal) markBackupImported();

    try {
      localStorage.setItem(modeKey(RESTORE_LOG_KEY), JSON.stringify({
        state: 'complete',
        completedAt: nowIso(),
        restoredId: saveGame.id
      }));
    } catch (_) {}
    return { success: true, saveGame };
  } catch (_) {
    return { success: false, reason: 'write-failed' };
  } finally {
    restoreLock = false;
  }
}

export async function ensureInitialSave() {
  const key = `${FALLBACK_KEY}_initial_${mode()}`;
  try {
    if (localStorage.getItem(key) === '1') return { success: true, skipped: true };
  } catch (_) {}
  const archive = await getSaveGames();
  if (archive.length) {
    try { localStorage.setItem(key, '1'); } catch (_) {}
    return { success: true, skipped: true };
  }
  const fields = collectSaveGameFields();
  if (!hasValidCurrentProgress()) return { success: true, skipped: true };
  const validExistingData =
    fields.progress.totalTasksCompleted > 0 ||
    fields.progress.totalChallengesCompleted > 0 ||
    fields.streak.currentStreak > 0 ||
    fields.diamonds > 0 ||
    fields.unlockedBackgrounds.length > 1 ||
    fields.learningProfile !== null;
  if (!validExistingData) return { success: true, skipped: true };
  const result = await createAutoSave();
  if (result.success) {
    try { localStorage.setItem(key, '1'); } catch (_) {}
  }
  return result;
}
