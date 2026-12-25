// Kopfnuss - Storage Manager
// Handles all localStorage operations with error handling

import { logError } from './logging.js';

/**
 * Dev mode setting key (stored separately, never has dev prefix)
 */
const DEV_MODE_KEY = 'kopfnuss_use_dev_balancing';

/**
 * Audio mute setting key (stored globally, never has dev prefix)
 */
const AUDIO_MUTED_KEY = 'kopfnuss_audio_muted';

/**
 * Cached dev mode state (initialized on first call, persists until page reload)
 * Using null to indicate not yet cached
 */
let cachedDevModeState = null;

/**
 * Load dev mode setting (this is stored separately and not affected by dev mode prefix)
 * This function is defined early because it's needed by getStoragePrefix()
 * Uses caching to avoid repeated localStorage reads
 * @returns {boolean} True if dev mode is enabled
 */
export function loadDevModeSetting() {
  // Return cached value if available
  if (cachedDevModeState !== null) {
    return cachedDevModeState;
  }
  
  try {
    const item = localStorage.getItem(DEV_MODE_KEY);
    if (item === null) {
      cachedDevModeState = false;
      return false;
    }
    cachedDevModeState = JSON.parse(item) === true;
    return cachedDevModeState;
  } catch (error) {
    logError('Error loading dev mode setting:', error);
    cachedDevModeState = false;
    return false;
  }
}

/**
 * Save dev mode setting
 * Note: Changing dev mode requires an app reload, so the cache will be refreshed
 * @param {boolean} useDevBalancing - Whether dev mode is enabled
 * @returns {boolean} Success status
 */
export function saveDevModeSetting(useDevBalancing) {
  try {
    localStorage.setItem(DEV_MODE_KEY, JSON.stringify(useDevBalancing));
    // Update cache (though app will reload anyway)
    cachedDevModeState = useDevBalancing;
    return true;
  } catch (error) {
    logError('Error saving dev mode setting:', error);
    return false;
  }
}

/**
 * Load audio muted setting (stored globally, not affected by dev mode prefix)
 * @returns {boolean} True if audio is muted
 */
export function loadAudioMutedSetting() {
  try {
    const item = localStorage.getItem(AUDIO_MUTED_KEY);
    if (item === null) {
      return false; // Audio enabled by default
    }
    return JSON.parse(item) === true;
  } catch (error) {
    logError('Error loading audio muted setting:', error);
    return false;
  }
}

/**
 * Save audio muted setting
 * @param {boolean} muted - Whether audio is muted
 * @returns {boolean} Success status
 */
export function saveAudioMutedSetting(muted) {
  try {
    localStorage.setItem(AUDIO_MUTED_KEY, JSON.stringify(muted));
    return true;
  } catch (error) {
    logError('Error saving audio muted setting:', error);
    return false;
  }
}

/**
 * Get the dev mode prefix based on current dev mode state
 * Uses cached dev mode state for performance
 * @returns {string} Prefix for storage keys ('kopfnuss_dev_' or 'kopfnuss_')
 */
function getStoragePrefix() {
  const useDevBalancing = loadDevModeSetting();
  return useDevBalancing ? 'kopfnuss_dev_' : 'kopfnuss_';
}

/**
 * Get storage key with appropriate prefix based on dev mode
 * @param {string} baseKey - Base storage key
 * @returns {string} Full storage key with prefix
 */
function getStorageKey(baseKey) {
  const prefix = getStoragePrefix();
  // Extract the base key name (remove 'kopfnuss_' prefix if present)
  const keyName = baseKey.replace('kopfnuss_', '');
  return prefix + keyName;
}

/**
 * Dynamic storage keys that respect dev mode
 */
const STORAGE_KEYS = {
  get CHALLENGES() { return getStorageKey('kopfnuss_challenges_'); },
  get PROGRESS() { return getStorageKey('kopfnuss_progress'); },
  get STREAK() { return getStorageKey('kopfnuss_streak'); },
  get DIAMONDS() { return getStorageKey('kopfnuss_diamonds'); },
  get DIAMONDS_EARNED() { return getStorageKey('kopfnuss_diamonds_earned'); },
  get UNLOCKED_BACKGROUNDS() { return getStorageKey('kopfnuss_unlocked_backgrounds'); },
  get SELECTED_BACKGROUND() { return getStorageKey('kopfnuss_selected_background'); },
  get LAST_KNOWN_PURCHASABLE_BACKGROUNDS() { return getStorageKey('kopfnuss_last_known_purchasable_backgrounds'); },
  get SHOP_OPENED_WITH_NEW_BACKGROUNDS() { return getStorageKey('kopfnuss_shop_opened_with_new'); },
  // Per-tab seen backgrounds for NEW badge logic
  get SEEN_STANDARD_BACKGROUNDS() { return getStorageKey('kopfnuss_seen_standard_backgrounds'); },
  get SEEN_PACKS_BACKGROUNDS() { return getStorageKey('kopfnuss_seen_packs_backgrounds'); },
  get SEEN_SEASONAL_BACKGROUNDS() { return getStorageKey('kopfnuss_seen_seasonal_backgrounds'); },
  // Streak Milestone & Background Packs storage keys
  get STREAK_STONES() { return getStorageKey('kopfnuss_streak_stones'); },
  get MILESTONE_PROGRESS() { return getStorageKey('kopfnuss_milestone_progress'); },
  get UNLOCKED_PACKS() { return getStorageKey('kopfnuss_unlocked_packs'); },
  get PACK_TASKS_SINCE_UNLOCK() { return getStorageKey('kopfnuss_pack_tasks_since_unlock'); },
  // Seasonal event storage keys (appended with event ID)
  get SEASONAL_CURRENCY() { return getStorageKey('kopfnuss_seasonal_currency_'); },
  get SEASONAL_TASK_COUNT() { return getStorageKey('kopfnuss_seasonal_tasks_'); },
  get SEASONAL_UNLOCKED_BACKGROUNDS() { return getStorageKey('kopfnuss_seasonal_backgrounds_'); },
  get SEASONAL_LAST_KNOWN_PURCHASABLE() { return getStorageKey('kopfnuss_seasonal_last_purchasable_'); },
  get EVENT_POPUP_SHOWN() { return getStorageKey('kopfnuss_event_popup_shown_'); },
  get EVENT_END_POPUP_SHOWN() { return getStorageKey('kopfnuss_event_end_popup_shown_'); },
  // Kopfnuss Challenge storage keys (appended with date)
  get KOPFNUSS_CHALLENGE() { return getStorageKey('kopfnuss_kopfnuss_challenge_'); },
  // Zeit-Challenge storage keys (appended with date)
  get ZEIT_CHALLENGE() { return getStorageKey('kopfnuss_zeit_challenge_'); }
};

/**
 * Get formatted date string for today (YYYY-MM-DD)
 * @returns {string} Date string
 */
export function getTodayDate() {
  const today = new Date();
  return today.toISOString().split('T')[0];
}

/**
 * Save data to localStorage with error handling
 * @param {string} key - Storage key
 * @param {*} data - Data to store (will be JSON stringified)
 * @returns {boolean} Success status
 */
export function saveToStorage(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (error) {
    logError('Error saving to localStorage:', error);
    return false;
  }
}

/**
 * Load data from localStorage with error handling
 * @param {string} key - Storage key
 * @param {*} defaultValue - Default value if key doesn't exist
 * @returns {*} Parsed data or default value
 */
export function loadFromStorage(key, defaultValue = null) {
  try {
    const item = localStorage.getItem(key);
    if (item === null) {
      return defaultValue;
    }
    return JSON.parse(item);
  } catch (error) {
    logError('Error loading from localStorage:', error);
    return defaultValue;
  }
}

/**
 * Remove data from localStorage
 * @param {string} key - Storage key
 * @returns {boolean} Success status
 */
export function removeFromStorage(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (error) {
    logError('Error removing from localStorage:', error);
    return false;
  }
}

/**
 * Save daily challenges
 * @param {Array} challenges - Array of challenge objects
 * @param {string} date - Date string (YYYY-MM-DD), defaults to today
 * @returns {boolean} Success status
 */
export function saveChallenges(challenges, date = getTodayDate()) {
  const key = STORAGE_KEYS.CHALLENGES + date;
  return saveToStorage(key, challenges);
}

/**
 * Load daily challenges
 * @param {string} date - Date string (YYYY-MM-DD), defaults to today
 * @returns {Array|null} Array of challenge objects or null
 */
export function loadChallenges(date = getTodayDate()) {
  const key = STORAGE_KEYS.CHALLENGES + date;
  return loadFromStorage(key, null);
}

export function removeChallenges(date = getTodayDate()) {
  return removeFromStorage(STORAGE_KEYS.CHALLENGES + date);
}
/**
 * Save overall progress
 * @param {Object} progress - Progress object
 * @returns {boolean} Success status
 */
export function saveProgress(progress) {
  return saveToStorage(STORAGE_KEYS.PROGRESS, progress);
}

/**
 * Load overall progress
 * @returns {Object} Progress object with default structure
 */
export function loadProgress() {
  return loadFromStorage(STORAGE_KEYS.PROGRESS, {
    totalTasksCompleted: 0,
    totalChallengesCompleted: 0,
    lastPlayedDate: null,
    tasksCompletedToday: 0
  });
}

/**
 * Save streak data
 * @param {Object} streak - Streak object
 * @returns {boolean} Success status
 */
export function saveStreak(streak) {
  return saveToStorage(STORAGE_KEYS.STREAK, streak);
}

/**
 * Load streak data
 * @returns {Object} Streak object with default structure
 */
export function loadStreak() {
  return loadFromStorage(STORAGE_KEYS.STREAK, {
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    isFrozen: false,
    lossReason: null // null, 'frozen', 'expired_restorable', 'expired_permanent'
  });
}

/**
 * PROD SAVEGAME ACCESS (for Dev Menu only)
 * These functions bypass dev mode prefix to access production savegame directly.
 * WARNING: Only use these in dev menu cheats to modify PROD savegame.
 */

/**
 * Load streak data from PROD savegame (bypasses dev mode prefix)
 * @returns {Object} Streak object with default structure
 */
export function loadProdStreak() {
  const prodKey = 'kopfnuss_streak';
  return loadFromStorage(prodKey, {
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    isFrozen: false,
    lossReason: null
  });
}

/**
 * Save streak data to PROD savegame (bypasses dev mode prefix)
 * @param {Object} streak - Streak object
 * @returns {boolean} Success status
 */
export function saveProdStreak(streak) {
  const prodKey = 'kopfnuss_streak';
  return saveToStorage(prodKey, streak);
}

/**
 * Load milestone progress from PROD savegame (bypasses dev mode prefix)
 * @returns {number} Current milestone progress (defaults to 0)
 */
export function loadProdMilestoneProgress() {
  const prodKey = 'kopfnuss_milestone_progress';
  return loadFromStorage(prodKey, 0);
}

/**
 * Save milestone progress to PROD savegame (bypasses dev mode prefix)
 * @param {number} progress - Current milestone progress count
 * @returns {boolean} Success status
 */
export function saveProdMilestoneProgress(progress) {
  const prodKey = 'kopfnuss_milestone_progress';
  return saveToStorage(prodKey, progress);
}

/**
 * Save diamond count
 * @param {number} diamonds - Number of diamonds
 * @returns {boolean} Success status
 */
export function saveDiamonds(diamonds) {
  return saveToStorage(STORAGE_KEYS.DIAMONDS, diamonds);
}

/**
 * Load diamond count
 * @returns {number} Number of diamonds
 */
export function loadDiamonds() {
  return loadFromStorage(STORAGE_KEYS.DIAMONDS, 0);
}

/**
 * Save total diamonds earned (for tracking spending correctly)
 * @param {number} count - Total diamonds earned historically
 * @returns {boolean} Success status
 */
export function saveDiamondsEarned(count) {
  return saveToStorage(STORAGE_KEYS.DIAMONDS_EARNED, count);
}

/**
 * Load total diamonds earned
 * @returns {number} Total diamonds earned historically
 */
export function loadDiamondsEarned() {
  return loadFromStorage(STORAGE_KEYS.DIAMONDS_EARNED, 0);
}

/**
 * Save Streak Stones count
 * @param {number} stones - Number of streak stones
 * @returns {boolean} Success status
 */
export function saveStreakStones(stones) {
  return saveToStorage(STORAGE_KEYS.STREAK_STONES, stones);
}

/**
 * Load Streak Stones count
 * @returns {number} Number of streak stones (defaults to 0)
 */
export function loadStreakStones() {
  return loadFromStorage(STORAGE_KEYS.STREAK_STONES, 0);
}

/**
 * Save milestone progress
 * @param {number} progress - Current milestone progress count
 * @returns {boolean} Success status
 */
export function saveMilestoneProgress(progress) {
  return saveToStorage(STORAGE_KEYS.MILESTONE_PROGRESS, progress);
}

/**
 * Load milestone progress
 * @returns {number} Current milestone progress (defaults to 0)
 */
export function loadMilestoneProgress() {
  return loadFromStorage(STORAGE_KEYS.MILESTONE_PROGRESS, 0);
}

/**
 * Save unlocked background packs
 * @param {Array<string>} packIds - Array of unlocked pack IDs
 * @returns {boolean} Success status
 */
export function saveUnlockedPacks(packIds) {
  return saveToStorage(STORAGE_KEYS.UNLOCKED_PACKS, packIds);
}

/**
 * Load unlocked background packs
 * @returns {Array<string>} Array of unlocked pack IDs (defaults to empty array)
 */
export function loadUnlockedPacks() {
  return loadFromStorage(STORAGE_KEYS.UNLOCKED_PACKS, []);
}

/**
 * Save pack tasks since unlock tracking
 * @param {Object} packTasks - Object mapping pack IDs to task counts
 * @returns {boolean} Success status
 */
export function savePackTasksSinceUnlock(packTasks) {
  return saveToStorage(STORAGE_KEYS.PACK_TASKS_SINCE_UNLOCK, packTasks);
}

/**
 * Load pack tasks since unlock tracking
 * @returns {Object} Object mapping pack IDs to task counts (defaults to empty object)
 */
export function loadPackTasksSinceUnlock() {
  return loadFromStorage(STORAGE_KEYS.PACK_TASKS_SINCE_UNLOCK, {});
}

/**
 * Save unlocked backgrounds
 * @param {Array<string>} unlockedBackgrounds - Array of unlocked background IDs
 * @returns {boolean} Success status
 */
export function saveUnlockedBackgrounds(unlockedBackgrounds) {
  return saveToStorage(STORAGE_KEYS.UNLOCKED_BACKGROUNDS, unlockedBackgrounds);
}

/**
 * Load unlocked backgrounds
 * @returns {Array<string>} Array of unlocked background IDs (default always includes 'default')
 */
export function loadUnlockedBackgrounds() {
  const backgrounds = loadFromStorage(STORAGE_KEYS.UNLOCKED_BACKGROUNDS, ['default']);
  // Ensure 'default' is always included
  if (!backgrounds.includes('default')) {
    backgrounds.unshift('default');
  }
  return backgrounds;
}

/**
 * Save selected background
 * @param {string} backgroundId - ID of the selected background
 * @returns {boolean} Success status
 */
export function saveSelectedBackground(backgroundId) {
  return saveToStorage(STORAGE_KEYS.SELECTED_BACKGROUND, backgroundId);
}

/**
 * Load selected background
 * @returns {string} ID of the selected background (defaults to 'default')
 */
export function loadSelectedBackground() {
  return loadFromStorage(STORAGE_KEYS.SELECTED_BACKGROUND, 'default');
}

/**
 * Save last known purchasable backgrounds
 * Used to detect newly purchasable backgrounds for celebration popup
 * @param {Array<string>} backgroundIds - Array of background IDs that were purchasable
 * @returns {boolean} Success status
 */
export function saveLastKnownPurchasableBackgrounds(backgroundIds) {
  return saveToStorage(STORAGE_KEYS.LAST_KNOWN_PURCHASABLE_BACKGROUNDS, backgroundIds);
}

/**
 * Load last known purchasable backgrounds
 * @returns {Array<string>} Array of background IDs that were purchasable (defaults to empty array)
 */
export function loadLastKnownPurchasableBackgrounds() {
  return loadFromStorage(STORAGE_KEYS.LAST_KNOWN_PURCHASABLE_BACKGROUNDS, []);
}

/**
 * Clear all app data for current mode (dev or prod)
 * Only clears data for the current mode, never affects the other mode
 * @returns {boolean} Success status
 */
export function clearAllData() {
  try {
    const isDevMode = loadDevModeSetting();
    const prefix = isDevMode ? 'kopfnuss_dev_' : 'kopfnuss_';
    
    // Get all keys that belong to current mode
    const keys = Object.keys(localStorage);
    const keysToRemove = keys.filter(key => {
      // Skip dev mode setting key - should never be cleared
      if (key === DEV_MODE_KEY) return false;
      
      if (isDevMode) {
        // In dev mode, only clear dev keys
        return key.startsWith('kopfnuss_dev_');
      } else {
        // In prod mode, only clear prod keys (exclude dev keys)
        return key.startsWith('kopfnuss_') && !key.startsWith('kopfnuss_dev_') && key !== DEV_MODE_KEY;
      }
    });
    
    // Remove filtered keys
    keysToRemove.forEach(key => localStorage.removeItem(key));
    
    return true;
  } catch (error) {
    logError('Error clearing data:', error);
    return false;
  }
}

/**
 * Get storage size info (for debugging)
 * @returns {Object} Storage info
 */
export function getStorageInfo() {
  try {
    let totalSize = 0;
    const keys = Object.keys(localStorage);
    const kopfnussKeys = keys.filter(key => key.startsWith('kopfnuss_'));
    
    kopfnussKeys.forEach(key => {
      const item = localStorage.getItem(key);
      totalSize += key.length + (item ? item.length : 0);
    });
    
    return {
      keyCount: kopfnussKeys.length,
      totalSizeBytes: totalSize,
      totalSizeKB: (totalSize / 1024).toFixed(2)
    };
  } catch (error) {
    logError('Error getting storage info:', error);
    return null;
  }
}

// ============================================
// SEASONAL EVENT STORAGE FUNCTIONS
// ============================================

/**
 * Save seasonal currency for an event
 * @param {string} eventId - ID of the event
 * @param {number} amount - Amount of seasonal currency
 * @returns {boolean} Success status
 */
export function saveSeasonalCurrency(eventId, amount) {
  const key = STORAGE_KEYS.SEASONAL_CURRENCY + eventId;
  return saveToStorage(key, amount);
}

/**
 * Load seasonal currency for an event
 * @param {string} eventId - ID of the event
 * @returns {number} Amount of seasonal currency (defaults to 0)
 */
export function loadSeasonalCurrency(eventId) {
  const key = STORAGE_KEYS.SEASONAL_CURRENCY + eventId;
  return loadFromStorage(key, 0);
}

/**
 * Save seasonal task count for an event
 * @param {string} eventId - ID of the event
 * @param {number} count - Number of tasks completed during the event
 * @returns {boolean} Success status
 */
export function saveSeasonalTaskCount(eventId, count) {
  const key = STORAGE_KEYS.SEASONAL_TASK_COUNT + eventId;
  return saveToStorage(key, count);
}

/**
 * Load seasonal task count for an event
 * @param {string} eventId - ID of the event
 * @returns {number} Number of tasks completed (defaults to 0)
 */
export function loadSeasonalTaskCount(eventId) {
  const key = STORAGE_KEYS.SEASONAL_TASK_COUNT + eventId;
  return loadFromStorage(key, 0);
}

/**
 * Save seasonal unlocked backgrounds for an event
 * @param {string} eventId - ID of the event
 * @param {Array<string>} backgroundIds - Array of unlocked background IDs
 * @returns {boolean} Success status
 */
export function saveSeasonalUnlockedBackgrounds(eventId, backgroundIds) {
  const key = STORAGE_KEYS.SEASONAL_UNLOCKED_BACKGROUNDS + eventId;
  return saveToStorage(key, backgroundIds);
}

/**
 * Load seasonal unlocked backgrounds for an event
 * @param {string} eventId - ID of the event
 * @returns {Array<string>} Array of unlocked background IDs (defaults to empty array)
 */
export function loadSeasonalUnlockedBackgrounds(eventId) {
  const key = STORAGE_KEYS.SEASONAL_UNLOCKED_BACKGROUNDS + eventId;
  return loadFromStorage(key, []);
}

/**
 * Save event popup shown status
 * @param {string} eventId - ID of the event
 * @param {boolean} shown - Whether the popup was shown
 * @param {number|null} occurrenceYear - Start year of the event occurrence
 * @returns {boolean} Success status
 */
export function saveEventPopupShown(eventId, shown, occurrenceYear = null) {
  const key = STORAGE_KEYS.EVENT_POPUP_SHOWN + eventId + (occurrenceYear === null ? '' : `_${occurrenceYear}`);
  return saveToStorage(key, shown);
}

/**
 * Load event popup shown status
 * @param {string} eventId - ID of the event
 * @param {number|null} occurrenceYear - Start year of the event occurrence
 * @returns {boolean} Whether the popup was shown (defaults to false)
 */
export function loadEventPopupShown(eventId, occurrenceYear = null) {
  const key = STORAGE_KEYS.EVENT_POPUP_SHOWN + eventId + (occurrenceYear === null ? '' : `_${occurrenceYear}`);
  return loadFromStorage(key, false);
}

/**
 * Save event end popup shown status
 * @param {string} eventId - ID of the event
 * @param {boolean} shown - Whether the end popup was shown
 * @param {number|null} occurrenceYear - Start year of the event occurrence
 * @returns {boolean} Success status
 */
export function saveEventEndPopupShown(eventId, shown, occurrenceYear = null) {
  const key = STORAGE_KEYS.EVENT_END_POPUP_SHOWN + eventId + (occurrenceYear === null ? '' : `_${occurrenceYear}`);
  return saveToStorage(key, shown);
}

/**
 * Load event end popup shown status
 * @param {string} eventId - ID of the event
 * @param {number|null} occurrenceYear - Start year of the event occurrence
 * @returns {boolean} Whether the end popup was shown (defaults to false)
 */
export function loadEventEndPopupShown(eventId, occurrenceYear = null) {
  const key = STORAGE_KEYS.EVENT_END_POPUP_SHOWN + eventId + (occurrenceYear === null ? '' : `_${occurrenceYear}`);
  return loadFromStorage(key, false);
}

/**
 * Save last known purchasable seasonal backgrounds for an event
 * @param {string} eventId - ID of the event
 * @param {Array<string>} backgroundIds - Array of background IDs that were purchasable
 * @returns {boolean} Success status
 */
export function saveSeasonalLastKnownPurchasable(eventId, backgroundIds) {
  const key = STORAGE_KEYS.SEASONAL_LAST_KNOWN_PURCHASABLE + eventId;
  return saveToStorage(key, backgroundIds);
}

/**
 * Load last known purchasable seasonal backgrounds for an event
 * @param {string} eventId - ID of the event
 * @returns {Array<string>} Array of background IDs (defaults to empty array)
 */
export function loadSeasonalLastKnownPurchasable(eventId) {
  const key = STORAGE_KEYS.SEASONAL_LAST_KNOWN_PURCHASABLE + eventId;
  return loadFromStorage(key, []);
}

// ============================================
// KOPFNUSS CHALLENGE STORAGE FUNCTIONS
// ============================================

/**
 * Save Kopfnuss Challenge state for a specific date
 * @param {Object} kopfnussState - Kopfnuss Challenge state object
 * @param {string} date - Date string (YYYY-MM-DD), defaults to today
 * @returns {boolean} Success status
 */
export function saveKopfnussChallenge(kopfnussState, date = getTodayDate()) {
  const key = STORAGE_KEYS.KOPFNUSS_CHALLENGE + date;
  return saveToStorage(key, kopfnussState);
}

/**
 * Load Kopfnuss Challenge state for a specific date
 * @param {string} date - Date string (YYYY-MM-DD), defaults to today
 * @returns {Object|null} Kopfnuss Challenge state or null if not found
 */
export function loadKopfnussChallenge(date = getTodayDate()) {
  const key = STORAGE_KEYS.KOPFNUSS_CHALLENGE + date;
  return loadFromStorage(key, null);
}

export function removeKopfnussChallenge(date = getTodayDate()) {
  return removeFromStorage(STORAGE_KEYS.KOPFNUSS_CHALLENGE + date);
}

// ============================================
// ZEIT-CHALLENGE STORAGE FUNCTIONS
// ============================================

/**
 * Save Zeit-Challenge state for a specific date
 * @param {Object} zeitState - Zeit-Challenge state object
 * @param {string} date - Date string (YYYY-MM-DD), defaults to today
 * @returns {boolean} Success status
 */
export function saveZeitChallenge(zeitState, date = getTodayDate()) {
  const key = STORAGE_KEYS.ZEIT_CHALLENGE + date;
  return saveToStorage(key, zeitState);
}

/**
 * Load Zeit-Challenge state for a specific date
 * @param {string} date - Date string (YYYY-MM-DD), defaults to today
 * @returns {Object|null} Zeit-Challenge state or null if not found
 */
export function loadZeitChallenge(date = getTodayDate()) {
  const key = STORAGE_KEYS.ZEIT_CHALLENGE + date;
  return loadFromStorage(key, null);
}

export function removeZeitChallenge(date = getTodayDate()) {
  return removeFromStorage(STORAGE_KEYS.ZEIT_CHALLENGE + date);
}

/**
 * Mark that shop has been opened with new backgrounds available
 * This is used to hide the "NEW" badge after shop is viewed once
 */
export function markShopOpenedWithNewBackgrounds() {
  return saveToStorage(STORAGE_KEYS.SHOP_OPENED_WITH_NEW_BACKGROUNDS, true);
}

/**
 * Check if shop was opened with new backgrounds
 * Returns false initially so badge shows on first new background
 * @returns {boolean}
 */
export function wasShopOpenedWithNewBackgrounds() {
  return loadFromStorage(STORAGE_KEYS.SHOP_OPENED_WITH_NEW_BACKGROUNDS, false);
}

/**
 * Clear the shop opened flag (called when new backgrounds become available)
 */
export function clearShopOpenedFlag() {
  return saveToStorage(STORAGE_KEYS.SHOP_OPENED_WITH_NEW_BACKGROUNDS, false);
}

/**
 * Load seen backgrounds for standard tab
 * @returns {Array<string>} Array of background IDs that have been seen
 */
export function loadSeenStandardBackgrounds() {
  return loadFromStorage(STORAGE_KEYS.SEEN_STANDARD_BACKGROUNDS, []);
}

/**
 * Save seen backgrounds for standard tab
 * @param {Array<string>} backgroundIds - Array of background IDs
 * @returns {boolean} Success status
 */
export function saveSeenStandardBackgrounds(backgroundIds) {
  return saveToStorage(STORAGE_KEYS.SEEN_STANDARD_BACKGROUNDS, backgroundIds);
}

/**
 * Load seen backgrounds for packs tab
 * @returns {Array<string>} Array of background IDs that have been seen
 */
export function loadSeenPacksBackgrounds() {
  return loadFromStorage(STORAGE_KEYS.SEEN_PACKS_BACKGROUNDS, []);
}

/**
 * Save seen backgrounds for packs tab
 * @param {Array<string>} backgroundIds - Array of background IDs
 * @returns {boolean} Success status
 */
export function saveSeenPacksBackgrounds(backgroundIds) {
  return saveToStorage(STORAGE_KEYS.SEEN_PACKS_BACKGROUNDS, backgroundIds);
}

/**
 * Load seen backgrounds for seasonal tab
 * @returns {Array<string>} Array of background IDs that have been seen
 */
export function loadSeenSeasonalBackgrounds() {
  return loadFromStorage(STORAGE_KEYS.SEEN_SEASONAL_BACKGROUNDS, []);
}

/**
 * Save seen backgrounds for seasonal tab
 * @param {Array<string>} backgroundIds - Array of background IDs
 * @returns {boolean} Success status
 */
export function saveSeenSeasonalBackgrounds(backgroundIds) {
  return saveToStorage(STORAGE_KEYS.SEEN_SEASONAL_BACKGROUNDS, backgroundIds);
}

export { STORAGE_KEYS };

export function loadLearningProfile() {
  return loadFromStorage(getStorageKey('learning_profile'));
}

export function saveLearningProfile(profile) {
  return saveToStorage(getStorageKey('learning_profile'), profile);
}
