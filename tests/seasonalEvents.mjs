import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const storedValues = new Map();
const storageTarget = {
  getItem: key => storedValues.get(key) ?? null,
  setItem: (key, value) => storedValues.set(key, value),
  removeItem: key => storedValues.delete(key)
};
Object.defineProperty(globalThis, 'localStorage', {
  value: new Proxy(storageTarget, {
    ownKeys: target => [...Reflect.ownKeys(target), ...storedValues.keys()],
    getOwnPropertyDescriptor: (target, key) =>
      storedValues.has(key)
        ? { configurable: true, enumerable: true, value: storedValues.get(key) }
        : Reflect.getOwnPropertyDescriptor(target, key)
  })
});

globalThis.fetch = async url => new Response(await readFile(url));
storedValues.set('kopfnuss_seasonal_currency_christmas', JSON.stringify(35));
storedValues.set('kopfnuss_seasonal_tasks_christmas', JSON.stringify(120));
storedValues.set(
  'kopfnuss_seasonal_backgrounds_christmas',
  JSON.stringify(['gingerbreadman', 'christmasCookies', 'snowyWinter'])
);
storedValues.set('kopfnuss_event_popup_shown_halloween', JSON.stringify(true));
storedValues.set('kopfnuss_event_end_popup_shown_halloween', JSON.stringify(false));

const NativeDate = globalThis.Date;
let currentDate = new NativeDate('2026-12-10T12:00:00');
globalThis.Date = class extends NativeDate {
  constructor(...args) {
    super(...(args.length === 0 ? [currentDate.getTime()] : args));
  }

  static now() {
    return currentDate.getTime();
  }
};
const setDate = date => {
  currentDate = new NativeDate(`${date}T12:00:00`);
};

const storage = await import('../logic/storageManager.js');
const events = await import('../logic/eventManager.js');

assert.equal(events.getActiveEvent().id, 'christmas');
assert.equal(events.getSeasonalCurrency(), 35);
assert.equal(events.getSeasonalTaskCount(), 120);
assert.equal(events.shouldShowEventStartPopup(), true);
events.markEventStartPopupShown();
assert.equal(events.shouldShowEventStartPopup(), false);
assert.equal(events.canUnlockSeasonalBackground('christmasTree').canUnlock, true);
assert.equal(events.unlockSeasonalBackground('christmasTree').success, true);
assert.equal(events.getSeasonalCurrency(), 33);

storage.saveSelectedBackground('christmasTree');
setDate('2026-12-29');
assert.equal(events.getActiveEvent(), null);
assert.equal(events.getSeasonalCurrency(), 0);
assert.equal(events.getSeasonalTaskCount(), 0);
assert.equal(events.addSeasonalCurrency(5).success, false);
assert.equal(events.incrementSeasonalTasks().success, false);
assert.equal(events.unlockSeasonalBackground('gingerbreadman').success, false);
assert.equal(events.isSeasonalBackgroundUsable('christmasTree'), true);
assert.equal(events.selectSeasonalBackground('snowyOwl').success, false);
assert.equal(events.selectSeasonalBackground('gingerbreadman').success, true);
assert.equal(storage.loadSelectedBackground(), 'gingerbreadman');
assert.equal(events.selectSeasonalBackground('christmasTree').success, true);
assert.equal(events.checkAndResetSeasonalBackground().wasReset, false);
assert.equal(storage.loadSelectedBackground(), 'christmasTree');
assert.equal(events.shouldShowEventEndPopup().event.occurrenceYear, 2026);
assert.equal(events.clearEventData('christmas'), false);
assert.deepEqual(events.getSeasonalEventProgress('christmas'), {
  currency: 33,
  taskCount: 120,
  unlockedBackgrounds: ['gingerbreadman', 'christmasCookies', 'snowyWinter', 'christmasTree']
});

const archivedBackgrounds = events.getSeasonalBackgroundsForShop();
assert.ok(archivedBackgrounds.some(background => background.id === 'christmasTree'));
assert.ok(!archivedBackgrounds.some(background => background.id === 'snowyOwl'));
assert.equal(new Set(archivedBackgrounds.map(background => background.id)).size, archivedBackgrounds.length);
assert.equal(events.canUnlockSeasonalBackground('snowyOwl').canUnlock, false);
events.markEventEndPopupShown('christmas', 2026);
assert.equal(events.shouldShowEventEndPopup().shouldShow, false);

setDate('2027-03-25');
assert.equal(events.getActiveEvent().id, 'easter');
assert.equal(events.getSeasonalCurrency(), 0);
assert.equal(events.addSeasonalCurrency(7).success, true);
assert.equal(events.incrementSeasonalTasks(3).success, true);
assert.equal(events.canUnlockSeasonalBackground('snowyOwl').reason, 'Background is for a different event');
assert.equal(events.getSeasonalEventProgress('christmas').currency, 33);
assert.equal(events.getSeasonalEventProgress('christmas').taskCount, 120);
const easterShopBackgrounds = events.getSeasonalBackgroundsForShop();
assert.ok(easterShopBackgrounds.some(background => background.eventId === 'easter' && !background.isUnlocked));
assert.ok(easterShopBackgrounds.some(background => background.id === 'christmasTree' && background.isUnlocked));
assert.equal(new Set(easterShopBackgrounds.map(background => background.id)).size, easterShopBackgrounds.length);

setDate('2027-05-20');
assert.equal(events.getActiveEvent(), null);
assert.equal(events.shouldShowEventEndPopup().shouldShow, false);
assert.equal(events.getSeasonalEventProgress('easter').currency, 7);
assert.equal(events.getSeasonalEventProgress('easter').taskCount, 3);
assert.equal(events.getSeasonalEventProgress('christmas').taskCount, 120);
assert.equal(events.isSeasonalBackgroundUsable('christmasTree'), true);
assert.ok(events.getSeasonalBackgroundsForShop().every(background => background.isUnlocked));

setDate('2027-12-02');
assert.equal(events.getActiveEvent().id, 'christmas');
assert.equal(events.getSeasonalCurrency(), 33);
assert.equal(events.getSeasonalTaskCount(), 120);
assert.equal(events.shouldShowEventStartPopup(), true);
assert.equal(events.canUnlockSeasonalBackground('christmasTree').reason, 'Already unlocked');
events.markEventStartPopupShown();
assert.equal(events.shouldShowEventStartPopup(), false);
setDate('2028-12-02');
assert.equal(events.shouldShowEventStartPopup(), true);

setDate('2026-12-31');
assert.equal(events.getActiveEvent().id, 'newYear');
assert.equal(events.shouldShowEventStartPopup(), true);
events.markEventStartPopupShown();
setDate('2027-01-07');
assert.equal(events.getActiveEvent().id, 'newYear');
assert.equal(events.shouldShowEventStartPopup(), false);
setDate('2027-01-08');
assert.equal(events.shouldShowEventEndPopup().event.occurrenceYear, 2026);
events.markEventEndPopupShown('newYear', 2026);
assert.equal(events.shouldShowEventEndPopup().shouldShow, false);
setDate('2027-12-31');
assert.equal(events.getActiveEvent().id, 'newYear');
assert.equal(events.shouldShowEventStartPopup(), true);

setDate('2026-10-16');
assert.equal(events.getActiveEvent().id, 'halloween');
assert.equal(events.shouldShowEventStartPopup(), true);
events.markEventStartPopupShown();
assert.equal(events.shouldShowEventStartPopup(), false);
assert.equal(storage.loadEventPopupShown('halloween', 2026), true);
assert.equal(storage.loadEventPopupShown('halloween'), true);
setDate('2026-11-02');
assert.equal(events.shouldShowEventEndPopup().event.occurrenceYear, 2026);
events.markEventEndPopupShown('halloween', 2026);
assert.equal(events.shouldShowEventEndPopup().shouldShow, false);
setDate('2027-10-16');
assert.equal(events.shouldShowEventStartPopup(), true);

storage.saveDevModeSetting(true);
storage.saveSeasonalCurrency('christmas', 4);
assert.equal(events.getSeasonalEventProgress('christmas').currency, 4);
assert.equal(storage.clearAllData(), true);
assert.equal(storage.loadSeasonalCurrency('christmas'), 0);
storage.saveDevModeSetting(false);
assert.equal(storage.loadSeasonalCurrency('christmas'), 33);
assert.equal(storage.clearAllData(), true);
assert.equal(storage.loadSeasonalCurrency('christmas'), 0);

console.log('Seasonal event persistence, ownership, occurrence popups, and reset OK.');
