import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const db = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    length: 0,
    key: () => null,
    getItem: key => db.get(key) ?? null,
    setItem: (key, value) => db.set(key, value),
    removeItem: key => db.delete(key)
  }
});
globalThis.fetch = async url => new Response(await readFile(url));

const storage = await import('../logic/storageManager.js');
const backup = await import('../logic/saveGameManager.js');
const config = await import('../logic/saveGameConfig.js');

storage.saveProgress({
  totalTasksCompleted: 49,
  totalChallengesCompleted: 3,
  lastPlayedDate: '2026-12-25',
  tasksCompletedToday: 4
});
storage.saveDiamonds(7);
storage.saveStreak({
  currentStreak: 3,
  longestStreak: 5,
  lastActiveDate: '2026-12-25',
  isFrozen: false,
  lossReason: null
});

for (let i = 0; i < 6; i++) {
  storage.saveProgress({
    totalTasksCompleted: 12 + i,
    totalChallengesCompleted: 3 + i,
    lastPlayedDate: '2026-12-25',
    tasksCompletedToday: 4
  });
  const result = await backup.createAutoSave('standard');
  assert.equal(result.success, true);
}

let saves = await backup.getSaveGames();
assert.equal(saves.length, 5);
assert.equal(new Set(saves.map(save => save.id)).size, 5);

const latest = saves[0];
const latestId = latest.id;
storage.saveDiamonds(99);
const updated = await backup.updateLatestSave({ lastAction: 'purchase' });
assert.equal(updated.success, true);
assert.equal(updated.saveGame.id, latestId);
assert.equal(updated.saveGame.diamonds, 99);

db.set('kopfnuss_savegame_archive_prod', JSON.stringify([null, { id: 'broken' }, ...await backup.getSaveGames()]));
saves = await backup.getSaveGames();
assert.equal(saves.every(save => backup.validateSaveGame(save).valid), true);

const exported = await backup.exportBackup();
assert.equal(['download-started', 'failed'].includes(exported.status), true);
assert.equal(exported.payload.saves.length <= 5, true);
assert.ok(exported.payload.saves.every(save => !Object.hasOwn(save, 'archive')));
const imported = await backup.importBackup(new Blob([JSON.stringify(exported.payload)]));
assert.equal(imported.success, true);
assert.equal(imported.saves[0].isCurrentExport, true);
assert.equal((await backup.importBackup(new Blob(['{"format":"invalid"}']))).success, false);

const snapshot = backup.createSaveGameSnapshot();
assert.ok(Object.hasOwn(snapshot.eventStates, 'christmas'));
assert.equal(Object.hasOwn(snapshot, 'archive'), false);

const day = 86400000;
const start = new Date('2026-01-01T12:00:00.000Z');
storage.saveProgress({
  totalTasksCompleted: 49,
  totalChallengesCompleted: 3,
  lastPlayedDate: '2026-01-01',
  tasksCompletedToday: 4
});
assert.equal(backup.shouldShowBackupReminder(start), false);
storage.saveProgress({
  totalTasksCompleted: 50,
  totalChallengesCompleted: 3,
  lastPlayedDate: '2026-01-01',
  tasksCompletedToday: 4
});
assert.equal(backup.shouldShowBackupReminder(start), true);
backup.markBackupExported(start);
assert.equal(backup.shouldShowBackupReminder(new Date(start.getTime() + 14 * day)), false);
storage.saveProgress({
  totalTasksCompleted: 51,
  totalChallengesCompleted: 3,
  lastPlayedDate: '2026-01-01',
  tasksCompletedToday: 5
});
assert.equal(backup.shouldShowBackupReminder(new Date(start.getTime() + 14 * day - 1000)), false);
assert.equal(backup.shouldShowBackupReminder(new Date(start.getTime() + 14 * day)), true);
const due = new Date(start.getTime() + 14 * day);
backup.postponeBackupReminder(due);
assert.equal(backup.shouldShowBackupReminder(new Date(due.getTime() + 14 * day - 1000)), false);
assert.equal(backup.shouldShowBackupReminder(new Date(due.getTime() + 14 * day)), true);
backup.setBackupRemindersEnabled(false);
assert.equal(backup.shouldShowBackupReminder(new Date(due.getTime() + 30 * day)), false);
backup.setBackupRemindersEnabled(true);
backup.markBackupImported(due);
assert.equal(backup.shouldShowBackupReminder(new Date(due.getTime() + 14 * day - 1000)), false);
assert.equal(backup.shouldShowBackupReminder(new Date(due.getTime() + 14 * day)), true);
assert.equal(config.SAVE_GAME_CONFIG.reminderIntervalDays, 14);

console.log('Savegame backup tests OK');
