import { SAVE_GAME_CONFIG } from './saveGameConfig.js';

const DATABASE_NAME = 'kopfnuss-folder-backup';
const DATABASE_VERSION = 1;
const STORE_NAME = 'settings';
const INDEX_FILENAME = 'kopfnuss-index.json';
const DIRECTORY_PREFIX = 'Kopfnuss-Autosicherungen';

function createId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createAutomaticFolderBackupService({
  getMode,
  createPayload,
  onBackupConfirmed,
  onUnavailable,
  storage = null
}) {
  let writeQueue = Promise.resolve();
  let operationId = 0;

  function isSupported() {
    const database = storage || globalThis.indexedDB;
    const fileHandle = globalThis.FileSystemFileHandle?.prototype;
    const directoryHandle = globalThis.FileSystemDirectoryHandle?.prototype;
    return globalThis.isSecureContext === true &&
      typeof globalThis.showDirectoryPicker === 'function' &&
      typeof globalThis.navigator?.locks?.request === 'function' &&
      typeof fileHandle?.createWritable === 'function' &&
      typeof directoryHandle?.getDirectoryHandle === 'function' &&
      typeof directoryHandle?.getFileHandle === 'function' &&
      typeof directoryHandle?.queryPermission === 'function' &&
      typeof directoryHandle?.requestPermission === 'function' &&
      (typeof database?.open === 'function' ||
        (typeof storage?.get === 'function' &&
          typeof storage?.put === 'function' &&
          typeof storage?.delete === 'function')) &&
      typeof globalThis.crypto?.subtle?.digest === 'function' &&
      typeof globalThis.TextEncoder === 'function';
  }

  function currentMode() {
    return getMode() === 'dev' ? 'dev' : 'prod';
  }

  function key() {
    return currentMode();
  }

  function withCrossTabLock(task) {
    return globalThis.navigator.locks.request(
      `kopfnuss-folder-backup-${currentMode()}`,
      { mode: 'exclusive' },
      task
    );
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = (storage || globalThis.indexedDB).open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Folder settings unavailable'));
    });
  }

  async function readSettings() {
    if (typeof storage?.get === 'function') return storage.get(key());
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(key());
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('Folder settings read failed'));
      });
    } finally {
      database.close();
    }
  }

  async function writeSettings(settings) {
    if (typeof storage?.put === 'function') {
      await storage.put(settings);
      return true;
    }
    const database = await openDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error('Folder settings write failed'));
        transaction.onabort = () => reject(transaction.error || new Error('Folder settings write aborted'));
        transaction.objectStore(STORE_NAME).put(settings);
      });
      return true;
    } finally {
      database.close();
    }
  }

  async function removeSettings() {
    if (typeof storage?.delete === 'function') {
      await storage.delete(key());
      return true;
    }
    const database = await openDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error('Folder settings removal failed'));
        transaction.onabort = () => reject(transaction.error || new Error('Folder settings removal aborted'));
        transaction.objectStore(STORE_NAME).delete(key());
      });
      return true;
    } finally {
      database.close();
    }
  }

  function isDirectoryHandle(handle) {
    return !!handle &&
      typeof handle.getDirectoryHandle === 'function' &&
      typeof handle.getFileHandle === 'function' &&
      typeof handle.queryPermission === 'function' &&
      typeof handle.requestPermission === 'function';
  }

  function canWrite(handle) {
    return isDirectoryHandle(handle) &&
      typeof handle.getFileHandle === 'function';
  }

  async function getStatus() {
    if (!isSupported()) return { supported: false, enabled: false, state: 'unsupported' };
    try {
      const settings = await readSettings();
      if (!settings?.enabled || !settings.handle) {
        return { supported: true, enabled: false, state: 'disabled' };
      }
      if (!isDirectoryHandle(settings.handle)) {
        return { supported: true, enabled: true, state: 'paused', reason: 'invalid-handle' };
      }
      let permission;
      try {
        permission = await settings.handle.queryPermission({ mode: 'readwrite' });
      } catch (_) {
        permission = 'denied';
      }
      return {
        supported: true,
        enabled: true,
        state: permission === 'granted'
          ? settings.state === 'warning' ? 'warning' : 'ready'
          : 'paused',
        reason: permission === 'granted' ? null : 'permission-required'
      };
    } catch (_) {
      return { supported: true, enabled: false, state: 'error', reason: 'storage-unavailable' };
    }
  }

  async function connect() {
    if (!isSupported()) return { success: false, status: 'unsupported' };
    const operation = operationId;
    let handle;
    try {
      handle = await globalThis.showDirectoryPicker({ mode: 'readwrite' });
    } catch (error) {
      return {
        success: false,
        status: error?.name === 'AbortError' ? 'cancelled' : 'failed'
      };
    }
    if (!canWrite(handle)) return { success: false, status: 'invalid-handle' };

    let permission;
    try {
      permission = await handle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        permission = await handle.requestPermission({ mode: 'readwrite' });
      }
    } catch (_) {
      permission = 'denied';
    }
    if (operation !== operationId) return { success: false, status: 'cancelled' };
    const settings = {
      key: key(),
      mode: currentMode(),
      enabled: true,
      handle,
      installationId: createId(),
      state: permission === 'granted' ? 'ready' : 'paused'
    };
    try {
      const stored = await withCrossTabLock(() => {
        if (operation !== operationId) return false;
        return writeSettings(settings);
      });
      if (stored === false) return { success: false, status: 'cancelled' };
    } catch (_) {
      return { success: false, status: 'storage-unavailable' };
    }
    if (operation !== operationId) return { success: false, status: 'cancelled' };
    return { success: permission === 'granted', status: permission === 'granted' ? 'connected' : 'permission-required' };
  }

  async function reconnect() {
    if (!isSupported()) return { success: false, status: 'unsupported' };
    const operation = operationId;
    let settings;
    try {
      settings = await readSettings();
    } catch (_) {
      return { success: false, status: 'storage-unavailable' };
    }
    if (!settings?.enabled || !isDirectoryHandle(settings.handle)) return connect();
    try {
      const permission = await settings.handle.requestPermission({ mode: 'readwrite' });
      if (operation !== operationId) return { success: false, status: 'cancelled' };
      settings.state = permission === 'granted' ? 'ready' : 'paused';
      await withCrossTabLock(() => {
        if (operation !== operationId) return false;
        return writeSettings(settings);
      });
      return { success: permission === 'granted', status: permission === 'granted' ? 'connected' : 'permission-required' };
    } catch (error) {
      if (error?.name === 'NotAllowedError') {
        settings.state = 'paused';
        try {
          await withCrossTabLock(() => {
            if (operation !== operationId) return false;
            return writeSettings(settings);
          });
        } catch (_) {}
        return { success: false, status: 'permission-required' };
      }
      return connect();
    }
  }

  async function disconnect() {
    operationId++;
    await writeQueue.catch(() => undefined);
    if (typeof storage?.delete !== 'function' &&
        typeof globalThis.indexedDB?.open !== 'function') return true;
    try {
      if (typeof globalThis.navigator?.locks?.request === 'function') {
        await withCrossTabLock(removeSettings);
      } else {
        await removeSettings();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function folderName(settings) {
    return `${DIRECTORY_PREFIX}-${settings.installationId}-${settings.mode}`;
  }

  function isNotFound(error) {
    return error?.name === 'NotFoundError';
  }

  async function getOwnedDirectory(handle, settings) {
    let directory;
    try {
      directory = await handle.getDirectoryHandle(folderName(settings));
    } catch (error) {
      if (!isNotFound(error)) throw error;
      directory = await handle.getDirectoryHandle(folderName(settings), { create: true });
      try {
        await directory.getFileHandle(INDEX_FILENAME);
        throw new Error('ownership-uncertain');
      } catch (indexError) {
        if (!isNotFound(indexError)) throw indexError;
      }
      const index = {
        format: 'kopfnuss-folder-backup-index',
        schemaVersion: 1,
        installationId: settings.installationId,
        mode: settings.mode,
        files: []
      };
      await writeJsonFile(directory, INDEX_FILENAME, JSON.stringify(index), true);
      return directory;
    }
    return directory;
  }

  async function readIndex(directory, settings) {
    let fileHandle;
    try {
      fileHandle = await directory.getFileHandle(INDEX_FILENAME);
    } catch (error) {
      throw new Error(isNotFound(error) ? 'ownership-uncertain' : 'folder-unavailable');
    }
    const file = await fileHandle.getFile();
    let index;
    try {
      index = JSON.parse(await file.text());
    } catch (_) {
      throw new Error('ownership-uncertain');
    }
    const expectedName = new RegExp(
      `^Kopfnuss_Backup_\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}_${settings.installationId}_[\\w-]{1,200}\\.json$`
    );
    if (index?.format !== 'kopfnuss-folder-backup-index' ||
        index.schemaVersion !== 1 ||
        index.installationId !== settings.installationId ||
        index.mode !== settings.mode ||
        !Array.isArray(index.files) ||
        index.files.length > 100 ||
        new Set(index.files.map(entry => entry?.name)).size !== index.files.length ||
        !index.files.every(entry =>
          entry && typeof entry.name === 'string' &&
          expectedName.test(entry.name) &&
          /^[a-f0-9]{64}$/.test(entry.digest) &&
          typeof entry.exportedAt === 'string' &&
          !Number.isNaN(Date.parse(entry.exportedAt))
        )) {
      throw new Error('ownership-uncertain');
    }
    return index;
  }

  async function writeJsonFile(directory, name, content, createOnly = false) {
    let fileHandle;
    if (createOnly) {
      fileHandle = await directory.getFileHandle(name, { create: true });
    } else {
      try {
        await directory.getFileHandle(name);
        throw new Error('file-already-exists');
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
      fileHandle = await directory.getFileHandle(name, { create: true });
    }
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(content);
      await writable.close();
    } catch (error) {
      try { await writable.abort(); } catch (_) {}
      throw error;
    }
    return fileHandle;
  }

  async function hash(value) {
    const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function verifyBackup(fileHandle, content, saveGame, settings) {
    const file = await fileHandle.getFile();
    const stored = await file.text();
    if (stored !== content) return false;
    let payload;
    try {
      payload = JSON.parse(stored);
    } catch (_) {
      return false;
    }
    return payload?.format === 'kopfnuss-savegame-backup' &&
      payload.formatVersion === SAVE_GAME_CONFIG.backupSchemaVersion &&
      payload.selectedSaveId === saveGame.id &&
      Array.isArray(payload.saves) &&
      payload.saves.some(entry => entry?.id === saveGame.id && entry.mode === settings.mode) &&
      payload.saves.every(entry => entry?.mode === settings.mode);
  }

  async function deleteOwnedFile(directory, settings, record) {
    const index = await readIndex(directory, settings);
    const currentRecord = index.files.find(entry => entry.name === record.name);
    if (!currentRecord || currentRecord.digest !== record.digest) return false;
    let fileHandle;
    try {
      fileHandle = await directory.getFileHandle(record.name);
    } catch (error) {
      if (isNotFound(error)) return true;
      return false;
    }
    const file = await fileHandle.getFile();
    const content = await file.text();
    if (await hash(content) !== record.digest) return false;
    let payload;
    try { payload = JSON.parse(content); } catch (_) { return false; }
    if (payload?.format !== 'kopfnuss-savegame-backup' ||
        !Array.isArray(payload.saves) ||
        payload.saves.some(save => save?.mode !== settings.mode)) return false;
    await directory.removeEntry(record.name);
    return true;
  }

  async function writeBackup(saveGame, operation) {
    if (!isSupported()) return { success: false, status: 'unsupported' };
    let settings;
    try {
      settings = await readSettings();
    } catch (_) {
      return { success: false, status: 'paused', reason: 'storage-unavailable' };
    }
    if (!settings?.enabled) return { success: false, status: 'disabled' };
    if (settings.state === 'paused') {
      return { success: false, status: 'paused', reason: settings.reason || 'reconnect-required' };
    }
    if (operation !== operationId) return { success: false, status: 'cancelled' };
    if (settings.mode !== currentMode() ||
        !/^[\w-]{1,100}$/.test(settings.installationId) ||
        !canWrite(settings.handle)) {
      await pause(settings, 'invalid-handle');
      return { success: false, status: 'paused', reason: 'invalid-handle' };
    }
    let permission;
    try {
      permission = await settings.handle.queryPermission({ mode: 'readwrite' });
    } catch (_) {
      permission = 'denied';
    }
    if (permission !== 'granted') {
      await pause(settings, 'permission-required');
      return { success: false, status: 'paused', reason: 'permission-required' };
    }
    if (operation !== operationId) return { success: false, status: 'cancelled' };

    try {
      const directory = await getOwnedDirectory(settings.handle, settings);
      const index = await readIndex(directory, settings);
      const payload = await createPayload(saveGame);
      const content = JSON.stringify(payload);
      const stamp = `${payload.exportedAt.slice(0, 10)}_${payload.exportedAt.slice(11, 16).replace(':', '-')}`;
      const name = `Kopfnuss_Backup_${stamp}_${settings.installationId}_${saveGame.id}.json`;
      let fileHandle;
      try {
        fileHandle = await directory.getFileHandle(name);
        throw new Error('file-already-exists');
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
      fileHandle = await writeJsonFile(directory, name, content);
      if (!await verifyBackup(fileHandle, content, saveGame, settings)) {
        throw new Error('verification-failed');
      }
      const record = {
        name,
        digest: await hash(content),
        exportedAt: payload.exportedAt
      };
      let records = [record, ...index.files.filter(entry => entry.name !== name)]
        .sort((a, b) => b.exportedAt.localeCompare(a.exportedAt));
      await writeJsonFile(directory, INDEX_FILENAME, JSON.stringify({
        ...index,
        files: records
      }), true);

      let rotationWarning = false;
      while (records.length > SAVE_GAME_CONFIG.externalLimit) {
        const oldest = records[records.length - 1];
        let removed = false;
        try {
          removed = await deleteOwnedFile(directory, settings, oldest);
        } catch (_) {}
        if (!removed) {
          rotationWarning = true;
          break;
        }
        records = records.slice(0, -1);
        try {
          await writeJsonFile(directory, INDEX_FILENAME, JSON.stringify({
            ...index,
            files: records
          }), true);
        } catch (_) {
          rotationWarning = true;
          break;
        }
      }
      if (operation !== operationId) return { success: false, status: 'cancelled' };
      settings.state = rotationWarning ? 'warning' : 'ready';
      try { await writeSettings(settings); } catch (_) {}
      if (onBackupConfirmed) await onBackupConfirmed(new Date(), saveGame);
      return {
        success: true,
        status: rotationWarning ? 'rotation-warning' : 'written',
        filename: name
      };
    } catch (error) {
      await pause(settings, error?.message || 'write-failed');
      return { success: false, status: 'paused', reason: error?.message || 'write-failed' };
    }
  }

  async function pause(settings, reason) {
    if (settings) {
      settings.state = 'paused';
      settings.reason = reason;
      try { await writeSettings(settings); } catch (_) {}
    }
    if (onUnavailable) onUnavailable(reason);
  }

  function write(saveGame) {
    const operation = operationId;
    const run = writeQueue.catch(() => undefined).then(() =>
      withCrossTabLock(() => writeBackup(saveGame, operation))
    );
    writeQueue = run.catch(() => undefined);
    return run;
  }

  return {
    isSupported,
    getStatus,
    connect,
    reconnect,
    disconnect,
    write
  };
}
