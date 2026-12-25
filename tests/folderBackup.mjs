import assert from 'node:assert/strict';
import { createAutomaticFolderBackupService } from '../logic/folderBackup.js';

globalThis.isSecureContext = true;

class MockFileHandle {
  constructor(name, directory) {
    this.name = name;
    this.directory = directory;
    this.content = '';
  }

  async createWritable() {
    const file = this;
    let nextContent = '';
    return {
      async write(value) {
        if (file.directory.failNextWrite) {
          file.directory.failNextWrite = false;
          throw new Error('simulated-write-failure');
        }
        nextContent = value;
      },
      async close() { file.content = nextContent; },
      async abort() {}
    };
  }

  async getFile() {
    return new Blob([this.content]);
  }
}

class MockDirectoryHandle {
  constructor(name = 'selected') {
    this.name = name;
    this.directories = new Map();
    this.files = new Map();
    this.permission = 'granted';
    this.queryCount = 0;
    this.requestCount = 0;
    this.failNextWrite = false;
    this.removed = [];
  }

  async queryPermission() {
    this.queryCount++;
    return this.permission;
  }

  async requestPermission() {
    this.requestCount++;
    return this.permission;
  }

  async getDirectoryHandle(name, options = {}) {
    if (this.directories.has(name)) return this.directories.get(name);
    if (!options.create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
    const directory = new MockDirectoryHandle(name);
    this.directories.set(name, directory);
    return directory;
  }

  async getFileHandle(name, options = {}) {
    if (this.files.has(name)) return this.files.get(name);
    if (!options.create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
    const file = new MockFileHandle(name, this);
    this.files.set(name, file);
    return file;
  }

  async removeEntry(name) {
    if (!this.files.delete(name)) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
    this.removed.push(name);
  }
}

globalThis.FileSystemFileHandle = MockFileHandle;
globalThis.FileSystemDirectoryHandle = MockDirectoryHandle;
const crossTabQueue = { promise: Promise.resolve() };
Object.defineProperty(globalThis, 'navigator', {
  value: {
    locks: {
      request(_name, _options, callback) {
        const next = crossTabQueue.promise.catch(() => undefined).then(callback);
        crossTabQueue.promise = next.catch(() => undefined);
        return next;
      }
    }
  },
  configurable: true
});

function payloadFor(saveGame) {
  return {
    format: 'kopfnuss-savegame-backup',
    formatVersion: 1,
    appVersion: '1.33.0',
    exportedAt: new Date(Date.UTC(2026, 11, 25, 12, 0, Number(saveGame.id.slice(-2)))).toISOString(),
    selectedSaveId: saveGame.id,
    saves: [saveGame]
  };
}

function setup({ mode = 'prod', root = new MockDirectoryHandle() } = {}) {
  const records = new Map();
  const storage = {
    get: async key => records.get(key) || null,
    put: async record => records.set(record.key, record),
    delete: async key => records.delete(key)
  };
  globalThis.showDirectoryPicker = async () => root;
  const service = createAutomaticFolderBackupService({
    getMode: () => mode,
    createPayload: async save => payloadFor(save),
    storage
  });
  return { service, root, records, storage };
}

const oldPicker = globalThis.showDirectoryPicker;
globalThis.showDirectoryPicker = undefined;
assert.equal(createAutomaticFolderBackupService({
  getMode: () => 'prod',
  createPayload: async () => ({}),
  storage: { get: async () => null, put: async () => {}, delete: async () => {} }
}).isSupported(), false);

const { service, root, records, storage } = setup();
const cancelled = createAutomaticFolderBackupService({
  getMode: () => 'prod',
  createPayload: async () => ({}),
  storage: { get: async () => null, put: async () => {}, delete: async () => {} }
});
globalThis.showDirectoryPicker = async () => {
  throw Object.assign(new Error('cancel'), { name: 'AbortError' });
};
assert.equal((await cancelled.connect()).status, 'cancelled');
globalThis.showDirectoryPicker = async () => root;
const manualBackup = await root.getFileHandle('Kopfnuss_Backup_2026-12-25_12-00.json', { create: true });
manualBackup.content = 'manual backup';

assert.equal((await service.connect()).status, 'connected');
assert.equal((await service.getStatus()).state, 'ready');
const setting = records.get('prod');
assert.equal(root.directories.size, 0);
assert.equal((await service.write({ id: 'save-01', mode: 'prod' })).success, true);
const managed = root.directories.get(`Kopfnuss-Autosicherungen-${setting.installationId}-prod`);
assert.ok(managed);

const concurrentResults = await Promise.all(
  Array.from({ length: 5 }, (_, index) => service.write({
    id: `save-${String(index + 2).padStart(2, '0')}`,
    mode: 'prod'
  }))
);
for (const result of concurrentResults) {
  assert.equal(result.success, true);
}
const savedFiles = [...managed.files.keys()].filter(name => name.endsWith('.json') && name !== 'kopfnuss-index.json');
assert.equal(savedFiles.length, 5);
assert.equal(managed.removed.length, 1);
assert.equal(manualBackup.content, 'manual backup');

const preserved = await managed.getFileHandle(`Kopfnuss_Backup_2026-12-25T12-00-00_${setting.installationId}_foreign.json`, { create: true });
preserved.content = 'manual or foreign file';
const anotherTab = createAutomaticFolderBackupService({
  getMode: () => 'prod',
  createPayload: async save => payloadFor(save),
  storage
});
const parallelWrites = await Promise.all([
  service.write({ id: 'save-07', mode: 'prod' }),
  anotherTab.write({ id: 'save-08', mode: 'prod' })
]);
assert.equal(parallelWrites.every(result => result.success), true);
assert.equal(managed.files.has(preserved.name), true);

const index = JSON.parse(await (await managed.getFileHandle('kopfnuss-index.json')).getFile().then(file => file.text()));
const oldest = await managed.getFileHandle(index.files[index.files.length - 1].name);
oldest.content = 'replaced by another file';
const beforeRotation = managed.files.size;
const rotation = await service.write({ id: 'save-09', mode: 'prod' });
assert.equal(rotation.status, 'rotation-warning');
assert.equal(managed.files.size, beforeRotation + 1);
assert.equal(oldest.content, 'replaced by another file');

root.permission = 'denied';
const requestsBefore = root.requestCount;
const queryBefore = root.queryCount;
const denied = await service.write({ id: 'save-10', mode: 'prod' });
assert.equal(denied.status, 'paused');
assert.equal(root.requestCount, requestsBefore);
assert.ok(root.queryCount > queryBefore);
assert.equal((await service.getStatus()).state, 'paused');

root.permission = 'granted';
assert.equal((await service.reconnect()).success, true);
assert.equal(root.requestCount, requestsBefore + 1);

const devSetup = setup({ mode: 'dev', root: new MockDirectoryHandle('dev') });
assert.equal((await devSetup.service.connect()).success, true);
assert.notEqual(devSetup.records.get('dev').installationId, setting.installationId);
assert.equal(records.has('dev'), false);

const externalFilesBeforeReset = [...managed.files.keys()];
assert.equal(await service.disconnect(), true);
assert.equal(records.has('prod'), false);
assert.deepEqual([...managed.files.keys()], externalFilesBeforeReset);

const failing = setup({ root: new MockDirectoryHandle('failing') });
assert.equal((await failing.service.connect()).success, true);
const failureSetting = failing.records.get('prod');
const oldBackup = await failing.service.write({ id: 'save-10', mode: 'prod' });
assert.equal(oldBackup.success, true);
const failureDir = failing.root.directories.get(`Kopfnuss-Autosicherungen-${failureSetting.installationId}-prod`);
failureDir.failNextWrite = true;
assert.equal((await failing.service.write({ id: 'save-11', mode: 'prod' })).success, false);
assert.ok([...failureDir.files.keys()].some(name => name.includes('_save-10.json')));

globalThis.showDirectoryPicker = oldPicker;
console.log('Folder backup tests OK');
