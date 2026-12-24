// Kopfnuss - Event Popup UI Module
// Manages event-related popups (event start, event info, event end)

import {
  getActiveEvent,
  getDaysUntilEventEnd,
  getSeasonalCurrency,
  getSeasonalTaskCount,
  getSeasonalEventProgress,
  markEventStartPopupShown,
  markEventEndPopupShown
} from '../logic/eventManager.js';
import { createConfettiEffect, removeConfettiPieces, processPopupQueue } from '../logic/popupManager.js';

/**
 * Show seasonal event start popup
 * Displayed once during each event occurrence
 * @param {Function} onClose - Callback when popup closes
 */
export function showEventStartPopup(onClose = null) {
  const activeEvent = getActiveEvent();
  if (!activeEvent) {
    if (onClose) onClose();
    return;
  }
  
  const daysRemaining = getDaysUntilEventEnd();
  const dayText = daysRemaining === 1 ? 'Tag' : 'Tage';
  const progress = getSeasonalEventProgress(activeEvent.id);
  const hasExistingProgress = progress.currency > 0 ||
    progress.taskCount > 0 ||
    progress.unlockedBackgrounds.length > 0;
  const resumeMessage = hasExistingProgress
    ? `<p class="event-resume-info">Dein gespeicherter Fortschritt wird fortgesetzt: ${progress.currency} ${activeEvent.currencyName}, ${progress.taskCount} Aufgaben und ${progress.unlockedBackgrounds.length} freigeschaltete Hintergründe.</p>`
    : '';
  
  const overlay = document.createElement('div');
  overlay.className = 'popup-overlay event-popup-overlay';
  overlay.id = 'event-start-popup-overlay';
  
  const popupCard = document.createElement('div');
  popupCard.className = 'popup-card event-popup-card event-start-card';
  
  popupCard.innerHTML = `
    <div class="event-emoticon-large">${activeEvent.emoticon}</div>
    <h2>${activeEvent.popupTitle}</h2>
    <p class="event-description">${activeEvent.popupDescription}</p>
    <div class="event-info-section">
      <p class="event-how-to">Schließe Super Challenges ab, um <strong>${activeEvent.currencyName}</strong> zu sammeln!</p>
      <p class="event-unlock-info">Schalte besondere saisonale Hintergründe frei!</p>
      ${resumeMessage}
    </div>
    <div class="event-end-date">
      <span>⏰ Noch <strong>${daysRemaining} ${dayText}</strong></span>
    </div>
    <button id="event-start-close-button" class="btn-primary btn-event">${activeEvent.emoticon} Hol ich mir!</button>
  `;
  
  overlay.appendChild(popupCard);
  document.body.appendChild(overlay);
  
  createConfettiEffect();
  
  const closeButton = document.getElementById('event-start-close-button');
  closeButton.addEventListener('click', () => {
    markEventStartPopupShown();
    overlay.remove();
    removeConfettiPieces();
    if (onClose && typeof onClose === 'function') {
      onClose();
    }
    processPopupQueue();
  });
}

/**
 * Show event info popup when countdown capsule is tapped
 * Similar to event start popup but doesn't mark as shown (can be viewed multiple times)
 * Uses popup queue system for sequential display
 */
export function showEventInfoPopup() {
  const activeEvent = getActiveEvent();
  if (!activeEvent) {
    processPopupQueue();
    return;
  }
  
  const daysRemaining = getDaysUntilEventEnd();
  const dayText = daysRemaining === 1 ? 'Tag' : 'Tage';
  const seasonalCurrency = getSeasonalCurrency();
  const seasonalTasks = getSeasonalTaskCount();
  
  const overlay = document.createElement('div');
  overlay.className = 'popup-overlay event-popup-overlay';
  overlay.id = 'event-info-popup-overlay';
  
  const popupCard = document.createElement('div');
  popupCard.className = 'popup-card event-popup-card event-info-card';
  
  popupCard.innerHTML = `
    <div class="event-emoticon-large">${activeEvent.emoticon}</div>
    <h2>${activeEvent.popupTitle}</h2>
    <p class="event-description">${activeEvent.popupDescription}</p>
    <div class="event-info-section">
      <div class="event-stats">
        <div class="event-stat">
          <span class="event-stat-icon">${activeEvent.emoticon}</span>
          <span class="event-stat-value">${seasonalCurrency}</span>
          <span class="event-stat-label">${activeEvent.currencyName}</span>
        </div>
        <div class="event-stat">
          <span class="event-stat-icon">✅</span>
          <span class="event-stat-value">${seasonalTasks}</span>
          <span class="event-stat-label">Aufgaben</span>
        </div>
      </div>
      <p class="event-how-to">Schließe Super Challenges ab, um <strong>${activeEvent.currencyName}</strong> zu sammeln!</p>
    </div>
    <div class="event-end-date">
      <span>⏰ Noch <strong>${daysRemaining} ${dayText}</strong></span>
    </div>
    <button id="event-info-close-button" class="btn-primary btn-event">${activeEvent.emoticon} Weiter!</button>
  `;
  
  overlay.appendChild(popupCard);
  document.body.appendChild(overlay);
  
  const closeButton = document.getElementById('event-info-close-button');
  closeButton.addEventListener('click', () => {
    overlay.remove();
    processPopupQueue();
  });
}

/**
 * Show seasonal event end popup
 * Displayed once during the week after an event occurrence ends
 * @param {Object} event - The event that ended
 * @param {Function} onClose - Callback when popup closes
 */
export function showEventEndPopup(event, onClose = null) {
  if (!event) {
    if (onClose) onClose();
    return;
  }
  
  const overlay = document.createElement('div');
  overlay.className = 'popup-overlay event-popup-overlay';
  overlay.id = 'event-end-popup-overlay';
  
  const popupCard = document.createElement('div');
  popupCard.className = 'popup-card event-popup-card event-end-card';
  
  popupCard.innerHTML = `
    <div class="event-emoticon-large">${event.emoticon}</div>
    <h2>${event.name}-Event beendet</h2>
    <p class="event-end-info">Das ${event.name}-Event ist vorbei!</p>
    <div class="event-end-details">
      <p>Deine freigeschalteten Hintergründe behältst du für immer.</p>
      <p>Deine ${event.currencyName} und dein Fortschritt bleiben gespeichert. Beim nächsten ${event.name}-Event geht es genau hier weiter!</p>
    </div>
    <button id="event-end-close-button" class="btn-primary">OK</button>
  `;
  
  overlay.appendChild(popupCard);
  document.body.appendChild(overlay);
  
  const closeButton = document.getElementById('event-end-close-button');
  closeButton.addEventListener('click', () => {
    markEventEndPopupShown(event.id, event.occurrenceYear);
    overlay.remove();
    if (onClose && typeof onClose === 'function') {
      onClose();
    }
    processPopupQueue();
  });
}
