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

storage.saveProgress({
  totalTasksCompleted: 12,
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
  const result = await backup.createAutoSave(i === 0 ? 'standard' : 'future');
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

console.log('Savegame backup tests OK');
