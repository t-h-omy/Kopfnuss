import * as storage from './storageManager.js';
import { SEASONAL_EVENTS, isUsingDevBalancing } from '../data/balancingLoader.js';
import { VERSION } from '../version.js';
import { SAVE_GAME_CONFIG } from './saveGameConfig.js';

const DB_NAME = 'kopfnuss-savegames';
const DB_STORE = 'savegames';
const DB_VERSION = 1;
const FALLBACK_KEY = 'kopfnuss_savegame_archive';
const COMPLETION_KEY = 'kopfnuss_completed_save_runs';
const RESTORE_LOG_KEY = 'kopfnuss_restore_log';

let writeQueue = Promise.resolve();
let restoreLock = false;
let lastSuccessfulSaveAt = null;
const completionListeners = new Set();

function nowIso() {
  return new Date().toISOString();
}

function mode() {
  return isUsingDevBalancing() ? 'dev' : 'prod';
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
  if (Array.isArray(SEASONAL_EVENTS)) {
    for (const event of SEASONAL_EVENTS) if (typeof event?.id === 'string') ids.add(event.id);
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const prefix = isUsingDevBalancing() ? 'kopfnuss_dev_seasonal_' : 'kopfnuss_seasonal_';
      if (key.startsWith(prefix)) {
        const parts = key.slice(prefix.length).split('_');
        if (parts[1]) ids.add(parts[1]);
      }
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
    return Array.isArray(value) ? value : [];
  } catch (_) {
    return [];
  }
}

function writeFallback(entries) {
  try {
    localStorage.setItem(fallbackKey(), JSON.stringify(entries));
    return true;
  } catch (error) {
    return false;
  }
}

async function readArchive() {
  try {
    const db = await openDatabase();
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
  try {
    const db = await openDatabase();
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
    return true;
  } catch (_) {
    return writeFallback(entries);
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
      restoreLock;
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
  return entries.filter(entry => entry && typeof entry.id === 'string' && entry.mode === mode() && validateSaveGame(entry).valid)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, SAVE_GAME_CONFIG.localLimit);
}

export async function getLatestSaveGame() {
  const entries = await getSaveGames();
  return entries[0] || null;
}

export function getLastSuccessfulSaveTime() {
  return lastSuccessfulSaveAt;
}

export function updateLatestSaveForAction(actionName) {
  return updateLatestSave({ lastAction: actionName });
}

export function recordCompletionSnapshot(completion) {
  const type = String(completion?.type || 'unknown');
  const date = storage.getTodayDate();
  const runId = String(completion?.runId || `${type}-${date}`);
  const stableId = `${type}:${runId}`;
  let completed = {};
  try {
    completed = JSON.parse(localStorage.getItem(COMPLETION_KEY) || '{}') || {};
  } catch (_) {}
  if (completed[stableId]) return Promise.resolve({ success: true, duplicate: true });
  const promise = createAutoSave(type).then(result => {
    if (result.success) {
      completed[stableId] = nowIso();
      try { localStorage.setItem(COMPLETION_KEY, JSON.stringify(completed)); } catch (_) {}
      for (const listener of completionListeners) listener({ type, runId });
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
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

export function validateSaveGame(input) {
  if (!isPlainObject(input)) return { valid: false, errors: ['Save game must be an object'] };
  const errors = [];
  if (typeof input.id !== 'string' || input.id.length < 1 || input.id.length > 200) errors.push('Invalid id');
  if (!isIsoDate(input.createdAt)) errors.push('Invalid createdAt');
  if (!isIsoDate(input.updatedAt)) errors.push('Invalid updatedAt');
  if (typeof input.appVersion !== 'string') errors.push('Invalid appVersion');
  if (input.schemaVersion !== 1) errors.push('Unsupported or invalid schemaVersion');
  if (!['prod', 'dev'].includes(input.mode)) errors.push('Invalid mode');
  if (!isPlainObject(input.progress)) errors.push('Invalid progress');
  if (!isPlainObject(input.streak)) errors.push('Invalid streak');
  if (!Number.isInteger(input.diamonds) || input.diamonds < 0) errors.push('Invalid diamonds');
  if (!Number.isInteger(input.diamondsEarned) || input.diamondsEarned < 0) errors.push('Invalid diamondsEarned');
  if (!Number.isInteger(input.streakStones) || input.streakStones < 0) errors.push('Invalid streakStones');
  if (!Number.isInteger(input.milestoneProgress) || input.milestoneProgress < 0) errors.push('Invalid milestoneProgress');
  if (!validateStringArray(input.unlockedPacks)) errors.push('Invalid unlockedPacks');
  if (!validateStringArray(input.unlockedBackgrounds)) errors.push('Invalid unlockedBackgrounds');
  if (typeof input.selectedBackground !== 'string') errors.push('Invalid selectedBackground');
  if (typeof input.audioMuted !== 'boolean') errors.push('Invalid audioMuted');
  if (!isPlainObject(input.eventStates)) errors.push('Invalid eventStates');
  for (const [eventId, state] of Object.entries(input.eventStates)) {
    if (typeof eventId !== 'string' || eventId.length > 100 || !isPlainObject(state)) {
      errors.push('Invalid event state');
      continue;
    }
    if (!Number.isInteger(state.currency) || state.currency < 0) errors.push(`Invalid currency for ${eventId}`);
    if (!Number.isInteger(state.taskCount) || state.taskCount < 0) errors.push(`Invalid taskCount for ${eventId}`);
    if (!validateStringArray(state.unlockedBackgrounds)) errors.push(`Invalid unlockedBackgrounds for ${eventId}`);
  }
  if (errors.length) return { valid: false, errors };
  return { valid: true, saveGame: input };
}

export function migrateSaveGame(input) {
  if (!isPlainObject(input)) return { success: false, reason: 'invalid-object' };
  if (input.schemaVersion === 1 || input.saveGameSchemaVersion === 1) {
    const copy = JSON.parse(JSON.stringify(input));
    if (!copy.schemaVersion) copy.schemaVersion = 1;
    const defaults = collectSaveGameFields();
    copy.progress = isPlainObject(copy.progress) ? copy.progress : defaults.progress;
    copy.dailyChallenges = copy.dailyChallenges == null ? null : copy.dailyChallenges;
    copy.challengeDate = typeof copy.challengeDate === 'string' ? copy.challengeDate : storage.getTodayDate();
    copy.kopfnussChallenge = copy.kopfnussChallenge ?? null;
    copy.zeitChallenge = copy.zeitChallenge ?? null;
    copy.streak = isPlainObject(copy.streak) ? copy.streak : defaults.streak;
    copy.diamonds = safeNumber(copy.diamonds);
    copy.diamondsEarned = safeNumber(copy.diamondsEarned);
    copy.streakStones = safeNumber(copy.streakStones);
    copy.milestoneProgress = safeNumber(copy.milestoneProgress);
    copy.unlockedPacks = validateStringArray(copy.unlockedPacks) ? copy.unlockedPacks : [];
    copy.packTasksSinceUnlock = isPlainObject(copy.packTasksSinceUnlock) ? copy.packTasksSinceUnlock : {};
    copy.unlockedBackgrounds = validateStringArray(copy.unlockedBackgrounds) ? copy.unlockedBackgrounds : ['default'];
    copy.selectedBackground = typeof copy.selectedBackground === 'string' ? copy.selectedBackground : 'default';
    copy.learningProfile = isPlainObject(copy.learningProfile) ? copy.learningProfile : null;
    copy.audioMuted = copy.audioMuted === true;
    copy.eventStates = isPlainObject(copy.eventStates) ? copy.eventStates : {};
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
    selectedBackground: typeof saveGame.selectedBackground === 'string' ? saveGame.selectedBackground : 'default'
  };
}

export async function exportBackup() {
  const selectedSave = createSaveGameSnapshot();
  const archive = await getSaveGames();
  const unique = new Map();
  for (const entry of archive) {
    const key = JSON.stringify(entry);
    if (!unique.has(key)) unique.set(key, entry);
  }
  const currentKey = JSON.stringify(selectedSave);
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
  return {
    success: true,
    selectedSaveId: typeof payload.selectedSaveId === 'string' ? payload.selectedSaveId : null,
    saves: migrated.map(saveGame => ({ saveGame, preview: previewSaveGame(saveGame) }))
  };
}

function writeAllowedGameFields(saveGame) {
  const game = saveGame;
  const writes = [];
  writes.push(storage.saveProgress(game.progress));
  if (game.challengeDate && Array.isArray(game.dailyChallenges)) writes.push(storage.saveChallenges(game.dailyChallenges, game.challengeDate));
  if (game.kopfnussChallenge) writes.push(storage.saveKopfnussChallenge(game.kopfnussChallenge, game.challengeDate || storage.getTodayDate()));
  if (game.zeitChallenge) writes.push(storage.saveZeitChallenge(game.zeitChallenge, game.challengeDate || storage.getTodayDate()));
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

export async function restoreSaveGame(saveGame) {
  const validation = validateSaveGame(saveGame);
  if (!validation.valid) return { success: false, reason: 'invalid-save', errors: validation.errors };
  if (restoreLock) return { success: false, reason: 'restore-in-progress' };
  restoreLock = true;
  try {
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
      localStorage.setItem(RESTORE_LOG_KEY, JSON.stringify({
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

    try {
      localStorage.setItem(RESTORE_LOG_KEY, JSON.stringify({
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
