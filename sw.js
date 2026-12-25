// Service Worker für Kopfnuss PWA
// Offline-Funktionalität und Caching mit Versionskontrolle
// BUILD_TIMESTAMP: 2026-12-25T17:40:00Z - Forces browser to detect SW changes

// Version wird aus version.js importiert (in SW context manuell definiert)
// Bei Updates: Version in version.js UND hier aktualisieren
const APP_VERSION = '1.33.0';
const CACHE_NAME = `kopfnuss-v${APP_VERSION}`;
const CACHE_PREFIX = 'kopfnuss-v';

const urlsToCache = [
  './',
  './index.html',
  './style.css',
  './main.js',
  './manifest.json',
  './version.js',
  './data/balancingLoader.js',
  './data/balancing_prod.json',
  './data/balancing_dev.json',
  './data/backgrounds_prod.json',
  './data/backgrounds_dev.json',
  './data/constants.js',
  './logic/taskGenerators.js',
  './logic/curriculum.js', './ui/profile.js',
  './logic/challengeGenerator.js',
  './logic/challengeStateManager.js',
  './logic/audioBootstrap.js',
  './logic/audioManager.js',
  './logic/taskFlow.js',
  './logic/streakManager.js',
  './logic/diamondManager.js',
  './logic/storageManager.js',
  './logic/saveGameConfig.js',
  './logic/saveGameManager.js',
  './logic/folderBackup.js',
  './ui/saveGameUI.js',
  './logic/taskScreenController.js',
  './logic/kopfnussTaskController.js',
  './logic/zeitChallengeTaskController.js',
  './logic/popupManager.js',
  './logic/logging.js',
  './logic/visualEffects.js',
  './logic/uiBridge.js',
  './logic/backgroundManager.js',
  './logic/eventManager.js',
  './ui/eventPopupUI.js',
  './ui/headerUI.js',
  './ui/shopUI.js',
  './assets/celebration/challenge-node-bg-1.webp',
  './assets/celebration/challenge-node-bg-2.webp',
  './assets/celebration/challenge-node-bg-3.webp',
  './assets/celebration/challenge-node-bg-4.webp',
  './assets/celebration/challenge-node-bg-5.webp',
  './assets/backgrounds/01_default/background_compressed.webp',
  './assets/backgrounds/02_standard/sunset_background_optimized.webp',
  './assets/backgrounds/02_standard/unicorn_background_optimized.webp',
  './assets/backgrounds/02_standard/candy_background_optimized.webp',
  './assets/backgrounds/02_standard/maine_coon_background_optimized.webp',
  './assets/backgrounds/02_standard/elefant_pattern_mobile.webp',
  './assets/backgrounds/02_standard/pomeranian_background_soft_optimized.webp',
  './assets/backgrounds/02_standard/snake_jungle_background_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/christmas_tree_presents_mobile.webp',
  './assets/backgrounds/seasonal-events/christmas/cookies_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/gingerbread_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/gnome_silhouette_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/ice_crystal_modern_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/northern_lights_2_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/origami_crane_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/penguin_background_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/reindeer_calf_silhouette_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/reindeer_silhouette_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/santa_hut_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/snow_background_mobile_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/snow_squirrel_optimized.webp',
  './assets/backgrounds/seasonal-events/christmas/snowy_owl_background_optimized.webp',
  './assets/backgrounds/seasonal-events/easter/bunnies_q92.webp',
  './assets/backgrounds/seasonal-events/easter/easter_cutout.webp',
  './assets/backgrounds/seasonal-events/easter/easter_soft_clay.webp',
  './assets/backgrounds/seasonal-events/easter/easter_watercolor.webp',
  './assets/backgrounds/seasonal-events/easter/eggs_q88.webp',
  './assets/backgrounds/seasonal-events/easter/forest_bg_optimized.webp',
  './assets/backgrounds/seasonal-events/easter/paper_cutout_optimized.webp',
  './assets/backgrounds/seasonal-events/easter/soft_gradient_shapes_optimized.webp',
  './assets/backgrounds/seasonal-events/new-years/confetti_optimized.webp',
  './assets/backgrounds/seasonal-events/new-years/lucky_symbols_optimized.webp',
  './assets/backgrounds/seasonal-events/new-years/silvester_fireworks_optimized.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/butterflies.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/cartoon_outline.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/cat.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/flamingo.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/icecream_pattern.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/ladybug.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/poolscene.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/puma_sleeping.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/savanna.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/soft_gradient_shapes.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/street_chalk.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/summer_fruits_glass_pattern.webp',
  './assets/backgrounds/seasonal-events/summer-vacation/watermelon_pattern.webp',
  './assets/backgrounds/seasonal-events/valentines/neon_hearts.webp',
  './assets/backgrounds/seasonal-events/valentines/origami_heart.webp',
  './assets/backgrounds/seasonal-events/valentines/pixel_hearts_mobile.webp',
  './assets/backgrounds/seasonal-events/valentines/pixelated_hearts.webp',
  './assets/backgrounds/seasonal-events/valentines/rose_pond.webp',
  './assets/backgrounds/seasonal-events/valentines/sunset_hearts.webp'
];

/**
 * Installation Event - Cache initialisieren
 * Wird ausgelöst wenn neuer Service Worker installiert wird
 */
self.addEventListener('install', (event) => {
  console.log('[SW] Installing version:', APP_VERSION);
  
  event.waitUntil(
    // First, delete ALL old caches to ensure clean slate
    caches.keys()
      .then((cacheNames) => {
        const oldCaches = cacheNames.filter((cacheName) => cacheName !== CACHE_NAME);
        return Promise.all(
          oldCaches.map((cacheName) => {
            console.log('[SW] Deleting old cache during install:', cacheName);
            return caches.delete(cacheName);
          })
        );
      })
      .then(() => caches.open(CACHE_NAME))
      .then((cache) => {
        console.log('[SW] Caching app files for version:', APP_VERSION);
        return cache.addAll(urlsToCache);
      })
      .then(() => {
        console.log('[SW] Installation complete');
        // Skip waiting und aktiviere sofort den neuen Service Worker
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error('[SW] Installation failed:', error);
      })
  );
});

/**
 * Activation Event - Alte Caches aufräumen
 * Wird ausgelöst wenn neuer Service Worker aktiviert wird
 */
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating version:', APP_VERSION);
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        // Finde alle alten Cache-Versionen
        const oldCaches = cacheNames.filter((cacheName) => {
          // Nur Kopfnuss-Caches berücksichtigen
          if (!cacheName.startsWith(CACHE_PREFIX)) {
            return false;
          }
          // Alte Versionen löschen
          return cacheName !== CACHE_NAME;
        });
        
        if (oldCaches.length > 0) {
          console.log('[SW] Deleting old caches:', oldCaches);
        }
        
        // Alle alten Caches löschen
        return Promise.all(
          oldCaches.map((cacheName) => {
            console.log('[SW] Deleting cache:', cacheName);
            return caches.delete(cacheName);
          })
        );
      })
      .then(() => {
        console.log('[SW] Activation complete, version:', APP_VERSION);
        // Übernehme Kontrolle über alle Clients sofort
        return self.clients.claim();
      })
      .catch((error) => {
        console.error('[SW] Activation failed:', error);
      })
  );
});

/**
 * Fetch Event - Network First Strategie mit Cache Fallback
 * Versucht zuerst Netzwerk, bei Fehler Cache
 */
self.addEventListener('fetch', (event) => {
  // Nur GET Requests cachen
  if (event.request.method !== 'GET') {
    return;
  }
  
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Prüfe ob Response gültig ist
        if (!response || response.status !== 200 || response.type === 'error') {
          return response;
        }
        
        // Clone Response für Cache
        const responseToCache = response.clone();
        
        // Speichere in Cache für Offline-Zugriff
        caches.open(CACHE_NAME)
          .then((cache) => {
            cache.put(event.request, responseToCache);
          })
          .catch((error) => {
            console.error('[SW] Cache put failed:', error);
          });
        
        return response;
      })
      .catch(() => {
        // Bei Netzwerkfehler versuche aus Cache zu laden
        return caches.match(event.request)
          .then((cachedResponse) => {
            if (cachedResponse) {
              console.log('[SW] Serving from cache:', event.request.url);
              return cachedResponse;
            }
            
            // Wenn auch im Cache nicht vorhanden, zeige Offline-Seite
            // (könnte später implementiert werden)
            console.log('[SW] No cache available for:', event.request.url);
            return new Response('Offline - Resource not available', {
              status: 503,
              statusText: 'Service Unavailable',
              headers: new Headers({
                'Content-Type': 'text/plain'
              })
            });
          });
      })
  );
});

/**
 * Message Event - Kommunikation mit der App
 * Ermöglicht der App, mit dem Service Worker zu kommunizieren
 */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({
      version: APP_VERSION,
      cacheName: CACHE_NAME
    });
  }
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CLEAR_CACHE') {
    console.log('[SW] Clearing all caches on request');
    event.waitUntil(
      caches.keys()
        .then((cacheNames) => {
          return Promise.all(
            cacheNames.map((cacheName) => {
              console.log('[SW] Deleting cache:', cacheName);
              return caches.delete(cacheName);
            })
          );
        })
        .then(() => {
          console.log('[SW] All caches cleared');
          // Re-cache essential files
          return caches.open(CACHE_NAME);
        })
        .then((cache) => {
          return cache.addAll(urlsToCache);
        })
        .then(() => {
          console.log('[SW] Cache refreshed with new files');
        })
    );
  }
});
