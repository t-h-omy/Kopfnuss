import {
  exportBackup,
  getBackupReminderSettings,
  getLastExternalExportAt,
  getLatestSaveGame,
  getSaveGameArchiveStatus,
  getSaveGames,
  importBackup,
  markBackupExported,
  createSaveGameSnapshot,
  connectAutomaticFolderBackup,
  disconnectAutomaticFolderBackup,
  getAutomaticFolderBackupStatus,
  isAutomaticFolderBackupSupported,
  previewSaveGame,
  reconnectAutomaticFolderBackup,
  restoreSaveGame,
  setBackupRemindersEnabled
} from '../logic/saveGameManager.js';
import { processPopupQueue } from '../logic/popupManager.js';

const OVERLAY_ID = 'savegame-ui-overlay';
let restoreInProgress = false;

function formatDate(value) {
  if (!value || Number.isNaN(Date.parse(value))) return 'Unbekanntes Datum';
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const day = date.toLocaleDateString('de-DE');
  const dayLabel = day === today.toLocaleDateString('de-DE')
    ? 'Heute'
    : day === yesterday.toLocaleDateString('de-DE') ? 'Gestern' : day;
  return `${dayLabel}, ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
}

function gradeLabel(profile) {
  return Number.isInteger(profile?.grade) ? `${profile.grade}. Klasse` : 'Keine Klasse';
}

function createOverlay(title) {
  document.getElementById(OVERLAY_ID)?.remove();
  const overlay = document.createElement('dialog');
  overlay.id = OVERLAY_ID;
  overlay.className = 'popup-overlay savegame-overlay';
  overlay.setAttribute('role', 'presentation');
  const card = document.createElement('section');
  card.className = 'popup-card savegame-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'savegame-dialog-title');
  const heading = document.createElement('h2');
  heading.id = 'savegame-dialog-title';
  heading.textContent = title;
  card.append(heading);
  overlay.append(card);
  document.body.append(overlay);
  overlay.showModal();
  const closeOnEscape = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      overlay.remove();
    }
  };
  overlay.addEventListener('keydown', closeOnEscape);
  overlay.addEventListener('cancel', event => {
    event.preventDefault();
    overlay.remove();
  });
  overlay.addEventListener('click', event => {
    if (event.target === overlay) overlay.remove();
  });
  return { overlay, card };
}

function makeButton(label, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function addStatus(card, text, kind = '') {
  const status = document.createElement('p');
  status.className = `savegame-status ${kind}`.trim();
  status.setAttribute('role', 'status');
  status.textContent = text;
  card.append(status);
  return status;
}

function folderStatusText(status) {
  if (status.state === 'ready') return 'Aktiv. Sicherungen werden nach abgeschlossenen Challenges im gewählten Ordner gespeichert.';
  if (status.state === 'warning') return 'Aktiv, aber ältere Sicherungen konnten nicht sicher rotiert werden. Bitte prüfe den Ordner.';
  if (status.state === 'paused') return 'Pausiert. Bitte verbinde den Ordner erneut, damit weitere Sicherungen erstellt werden können.';
  if (status.state === 'error') return 'Der Ordnerzugriff kann derzeit nicht gespeichert werden.';
  return 'Aus. Deine lokalen Speicherstände und manuelle Backups funktionieren weiterhin.';
}

async function renderFolderBackupControls(container) {
  if (!isAutomaticFolderBackupSupported()) {
    container.remove();
    return;
  }
  const status = await getAutomaticFolderBackupStatus();
  container.replaceChildren();
  container.className = 'savegame-folder-backup';
  const title = document.createElement('h3');
  title.textContent = '📁 Automatische Ordnersicherung';
  const description = document.createElement('p');
  description.textContent = folderStatusText(status);
  container.append(title, description);
  if (status.state === 'paused' || status.state === 'warning') {
    const detail = document.createElement('p');
    detail.textContent = status.state === 'warning'
      ? 'Aus Sicherheitsgründen wurden möglicherweise ältere Dateien nicht gelöscht. Bitte prüfe den Sicherungsordner.'
      : 'Während des Spiels wird keine Berechtigungsabfrage geöffnet.';
    container.append(detail);
  }

  const button = makeButton(
    status.enabled
      ? status.state === 'paused' || status.state === 'error' ? 'Erneut verbinden' : 'Ordnersicherung deaktivieren'
      : '📁 Automatische Ordnersicherung',
    'btn-secondary',
    async event => {
      const action = event.currentTarget;
      action.disabled = true;
      if (status.enabled && status.state !== 'paused' && status.state !== 'error') {
        const removed = await disconnectAutomaticFolderBackup();
        if (!removed) addStatus(container, 'Die Ordnerverknüpfung konnte nicht entfernt werden.', 'error');
        else await renderFolderBackupControls(container);
        return;
      }
      if (status.enabled) {
        const result = await reconnectAutomaticFolderBackup();
        if (!result.success && result.status !== 'permission-required') {
          addStatus(container, 'Der Ordner konnte nicht verbunden werden. Wähle ihn erneut aus.', 'error');
        }
        await renderFolderBackupControls(container);
        return;
      }

      const explanation = document.createElement('p');
      explanation.textContent = 'Kopfnuss verwaltet in diesem Ordner einen eigenen Unterordner mit bis zu fünf automatischen Sicherungen. Manuelle Backups bleiben getrennt. Du kannst die Sicherung jederzeit wieder ausschalten; vorhandene Dateien bleiben erhalten.';
      const actions = document.createElement('div');
      actions.className = 'savegame-actions';
      const select = makeButton('Ordner auswählen', 'btn-primary', async selectEvent => {
        selectEvent.currentTarget.disabled = true;
        const result = await connectAutomaticFolderBackup();
        if (result.status === 'cancelled') {
          await renderFolderBackupControls(container);
          return;
        }
        if (!result.success && result.status !== 'permission-required') {
          addStatus(container, 'Der Ordnerzugriff konnte nicht eingerichtet werden.', 'error');
        }
        await renderFolderBackupControls(container);
      });
      actions.append(
        select,
        makeButton('Abbrechen', 'btn-secondary', () => renderFolderBackupControls(container))
      );
      container.append(explanation, actions);
      select.focus();
    }
  );
  container.append(button);
}

function renderPreview(target, preview, { selected = false, currentExport = false } = {}) {
  const article = document.createElement('div');
  article.className = `savegame-preview${selected ? ' selected' : ''}`;
  const title = document.createElement('strong');
  title.textContent = formatDate(preview.updatedAt || preview.createdAt);
  article.append(title);
  if (currentExport) {
    const current = document.createElement('span');
    current.className = 'savegame-current-label';
    current.textContent = 'Aktueller Exportstand';
    article.append(current);
  }
  const details = document.createElement('p');
  const profile = preview.learningProfile;
  details.textContent = `${preview.diamonds ?? 0} 💎 · ${preview.streak ?? 0} Tage Streak · ${preview.totalTasksCompleted ?? 0} Aufgaben · ${gradeLabel(profile)} · ${(preview.unlockedBackgrounds || []).length} Hintergründe`;
  article.append(details);
  target.append(article);
  return article;
}

function showSelection({ saves, onRestored, source = 'local' }) {
  let selectedIndex = 0;
  const indexed = saves.map((entry, index) => ({
    ...entry,
    preview: entry.preview || previewSaveGame(entry.saveGame || entry),
    saveGame: entry.saveGame || entry,
    originalIndex: index
  }));
  const render = () => {
    const { overlay, card } = createOverlay('Spielstand laden?');
    const warning = document.createElement('p');
    warning.textContent = 'Dein aktueller Fortschritt wird durch den ausgewählten Spielstand ersetzt.';
    card.append(warning);
    const list = document.createElement('div');
    list.className = 'savegame-list';
    const current = previewSaveGameFromCurrent();
    indexed.forEach((entry, index) => {
      const wrapper = document.createElement('button');
      wrapper.type = 'button';
      wrapper.className = `savegame-choice${index === selectedIndex ? ' selected' : ''}`;
      wrapper.setAttribute('aria-pressed', index === selectedIndex ? 'true' : 'false');
      wrapper.addEventListener('click', () => {
        selectedIndex = index;
        render();
      });
      renderPreview(wrapper, entry.preview, {
        selected: index === selectedIndex,
        currentExport: entry.isCurrentExport === true
      });
      list.append(wrapper);
    });
    card.append(list);

    const selected = indexed[selectedIndex];
    if (current.totalTasksCompleted > 0 || current.diamonds > 0) {
      const comparison = document.createElement('p');
      comparison.className = 'savegame-comparison';
      comparison.textContent = `Jetzt: ${current.totalTasksCompleted} Aufgaben · ${current.diamonds} 💎 · ${current.streak} Streak → Auswahl: ${selected.preview.totalTasksCompleted ?? 0} Aufgaben · ${selected.preview.diamonds ?? 0} 💎 · ${selected.preview.streak ?? 0} Streak`;
      card.append(comparison);
    }

    const actions = document.createElement('div');
    actions.className = 'savegame-actions';
    actions.append(
      makeButton('Spielstand laden', 'btn-primary', async event => {
        if (restoreInProgress) return;
        const button = event.currentTarget;
        restoreInProgress = true;
        button.disabled = true;
        const result = await restoreSaveGame(selected.saveGame, { fromExternal: source === 'external' });
        restoreInProgress = false;
        if (!result.success) {
          button.disabled = false;
          addStatus(card, 'Der Spielstand konnte nicht geladen werden. Dein aktueller Fortschritt bleibt erhalten.', 'error');
          return;
        }
        overlay.remove();
        addSuccessNotice('Spielstand erfolgreich geladen.');
        if (onRestored) onRestored();
      }),
      makeButton('Abbrechen', 'btn-secondary', () => overlay.remove())
    );
    card.append(actions);
    card.querySelector('.btn-primary')?.focus();
  };
  render();
}

function previewSaveGameFromCurrent() {
  return previewSaveGame(createSaveGameSnapshot());
}

function addSuccessNotice(message) {
  const notice = document.createElement('div');
  notice.className = 'savegame-success-notice';
  notice.setAttribute('role', 'status');
  notice.textContent = message;
  document.body.append(notice);
  setTimeout(() => notice.remove(), 2500);
}

function makeFileInput() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.className = 'visually-hidden';
  input.setAttribute('aria-label', 'Backup-Datei auswählen');
  document.body.append(input);
  return input;
}

export function openSaveGameImport({ onRestored = null } = {}) {
  const input = makeFileInput();
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    const result = await importBackup(file);
    if (!result.success || !result.saves.length) {
      const { card } = createOverlay('Backup laden');
      addStatus(card, 'Diese Datei ist kein gültiges Kopfnuss-Backup. Dein aktueller Spielstand wurde nicht verändert.', 'error');
      card.append(makeButton('Schließen', 'btn-secondary', () => document.getElementById(OVERLAY_ID)?.remove()));
      return;
    }
    showSelection({
      saves: result.saves,
      onRestored,
      source: 'external'
    });
  }, { once: true });
  input.addEventListener('cancel', () => input.remove(), { once: true });
  input.click();
}

export async function openSaveGameMenu({ onClose = null, onRestored = null } = {}) {
  const { overlay, card } = createOverlay('💾 Spielstand');
  const saves = await getSaveGames();
  const latest = await getLatestSaveGame();
  const settings = getBackupReminderSettings();
  const localStatus = document.createElement('p');
  localStatus.className = 'savegame-local-status';
  localStatus.textContent = latest
    ? `Lokaler Speicherstand (${getSaveGameArchiveStatus() === 'indexeddb' ? 'IndexedDB' : 'Gerätespeicher'}): zuletzt gesichert ${formatDate(latest.updatedAt)}.`
    : getSaveGameArchiveStatus() === 'error'
      ? 'Der lokale Speicher ist derzeit nicht verfügbar.'
      : 'Noch keine automatischen Speicherstände auf diesem Gerät.';
  card.append(localStatus);
  const externalTime = getLastExternalExportAt();
  const externalStatus = document.createElement('p');
  externalStatus.className = 'savegame-external-status';
  externalStatus.textContent = externalTime
    ? `Letztes externes Backup: ${formatDate(externalTime)}.`
    : 'Noch kein Backup-Download gestartet.';
  card.append(externalStatus);

  const reassurance = document.createElement('p');
  reassurance.textContent = 'Automatische Speicherstände bleiben auf diesem Gerät. Mit einem Backup kannst du deinen Fortschritt auch nach einem Gerätewechsel wiederherstellen.';
  card.append(reassurance);

  const exportButton = makeButton('Backup sichern', 'btn-primary', async buttonEvent => {
    const button = buttonEvent.currentTarget;
    button.disabled = true;
    try {
      const result = await exportBackup({ archiveEntries: saves });
      if (result.status === 'download-started') {
        markBackupExported();
        externalStatus.textContent = 'Download gestartet. Bewahre die Datei an einem sicheren Ort auf.';
      } else {
        addStatus(card, 'Der Download konnte nicht gestartet werden. Es wurde kein Backup-Zeitpunkt gespeichert.', 'error');
      }
    } catch (_) {
      addStatus(card, 'Der Download konnte nicht gestartet werden. Es wurde kein Backup-Zeitpunkt gespeichert.', 'error');
    } finally {
      button.disabled = false;
    }
  });
  const loadButton = makeButton('Backup laden', 'btn-secondary', () => openSaveGameImport({ onRestored }));
  card.append(exportButton, loadButton);

  const folderControls = document.createElement('section');
  folderControls.className = 'savegame-folder-backup';
  card.append(folderControls);
  await renderFolderBackupControls(folderControls);

  const reminderLabel = document.createElement('label');
  reminderLabel.className = 'savegame-reminder-toggle';
  const reminder = document.createElement('input');
  reminder.type = 'checkbox';
  reminder.checked = settings.enabled;
  reminder.addEventListener('change', () => setBackupRemindersEnabled(reminder.checked));
  const reminderText = document.createElement('span');
  reminderText.textContent = 'An Backups erinnern · Alle 14 Tage bei neuem Fortschritt';
  reminderLabel.append(reminder, reminderText);
  card.append(reminderLabel);

  if (saves.length) {
    const listTitle = document.createElement('h3');
    listTitle.textContent = 'Automatische Speicherstände';
    card.append(listTitle);
    const list = document.createElement('div');
    list.className = 'savegame-list';
    saves.forEach((save, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `savegame-choice${index === 0 ? ' newest' : ''}`;
      button.setAttribute('aria-label', `Spielstand ${formatDate(save.updatedAt)} auswählen`);
      renderPreview(button, {
        ...previewSaveGame(save),
        learningProfile: save.learningProfile,
        unlockedBackgrounds: save.unlockedBackgrounds
      }, { selected: index === 0 });
      button.addEventListener('click', () => showSelection({
        saves: [save],
        onRestored,
        source: 'local'
      }));
      list.append(button);
    });
    card.append(list);
  }

  const closeButton = makeButton('Schließen', 'btn-secondary', () => {
    overlay.remove();
    if (onClose) onClose();
  });
  card.append(closeButton);
  closeButton.focus();
}

export async function openLocalSaveRecovery({ onRestored = null, onNewGame = null } = {}) {
  const saves = await getSaveGames();
  if (!saves.length) return false;
  const { overlay, card } = createOverlay('Wir haben einen gespeicherten Spielstand gefunden!');
  const text = document.createElement('p');
  text.textContent = 'Möchtest du weiterspielen?';
  card.append(text);
  const actions = document.createElement('div');
  actions.className = 'savegame-actions';
  actions.append(
    makeButton('Weiterspielen', 'btn-primary', async () => {
      const result = await restoreSaveGame(saves[0]);
      if (!result.success) {
        addStatus(card, 'Der gespeicherte Spielstand konnte nicht geladen werden.', 'error');
        return;
      }
      overlay.remove();
      if (onRestored) onRestored();
    }),
    makeButton('Anderen Spielstand wählen', 'btn-secondary', () => {
      showSelection({ saves, onRestored, source: 'local' });
    }),
    makeButton('Neu anfangen', 'btn-secondary', () => {
      const confirm = document.createElement('div');
      confirm.className = 'savegame-confirm-reset';
      confirm.textContent = 'Vorhandene lokale Daten werden dadurch nicht wiederherstellbar überschrieben. Wirklich neu anfangen?';
      const yes = makeButton('Neu anfangen', 'btn-danger', () => {
        overlay.remove();
        if (onNewGame) onNewGame();
      });
      const no = makeButton('Abbrechen', 'btn-secondary', () => confirm.remove());
      confirm.append(yes, no);
      card.append(confirm);
      yes.focus();
    })
  );
  card.append(actions);
  return true;
}

export function showBackupReminder({ onExport = null, onPostpone = null } = {}) {
  const { overlay, card } = createOverlay('💾 Sicher ist sicher!');
  const description = document.createElement('p');
  description.textContent = 'Du hast schon richtig viel geschafft! Sichere deinen Spielstand, damit deine Diamanten, Hintergründe und Fortschritte auch bei einem Gerätewechsel erhalten bleiben.';
  card.append(description);
  const actions = document.createElement('div');
  actions.className = 'savegame-actions';
  let dismissed = false;
  let handleBack;
  const postpone = () => {
    if (dismissed) return;
    dismissed = true;
    if (handleBack) window.removeEventListener('popstate', handleBack);
    if (onPostpone) onPostpone();
    overlay.remove();
    processPopupQueue();
  };
  actions.append(
    makeButton('Spielstand sichern', 'btn-primary', async () => {
      const started = onExport ? await onExport() : false;
      addSuccessNotice(started
        ? 'Download gestartet. Bewahre die Datei an einem sicheren Ort auf.'
        : 'Der Download konnte nicht gestartet werden.');
      overlay.remove();
      processPopupQueue();
    }),
    makeButton('Später', 'btn-secondary', postpone)
  );
  const close = makeButton('×', 'savegame-close-button', postpone);
  close.setAttribute('aria-label', 'Später erinnern');
  card.prepend(close);
  card.append(actions);
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') postpone();
  });
  overlay.addEventListener('cancel', event => {
    event.preventDefault();
    postpone();
  });
  overlay.addEventListener('click', event => {
    if (event.target === overlay) postpone();
  });
  handleBack = postpone;
  window.addEventListener('popstate', handleBack, { once: true });
  return overlay;
}
