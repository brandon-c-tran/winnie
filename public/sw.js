// Versioned files are served cache-first: change a file, bump its ?v= tag and CACHE.
const CACHE = "winnie-v4-20261216-entry";
const SHELL = [
  "/entry-history.css?v=4.38",
  "/entry-history.js?v=4.38",
  "/app/entry-history-view.js?v=4.38",
  "/room-art.js?v=4.38",
  "/fetch-play.js?v=4.38",
  "/app/room-design.js?v=4.38",
  "/room-design.css?v=4.38",
  "/routine-times.js?v=4.38",
  "/app/routine-view.js?v=4.38",
  "/journal.js?v=4.38",
  "/app/bay.js?v=4.38",
  "/app/journal-view.js?v=4.38",
  "/history.css?v=4.38",
  "/photo-history.js?v=4.38",
  "/app/photo-history-view.js?v=4.38",
  "/daily-care.css?v=4.38",
  "/care-context.js?v=4.38",
  "/app/meal.js?v=4.38",
  "/app/meal-history.js?v=4.38",
  "/app/med-log.js?v=4.38",
  "/meal-rhythm.js?v=4.38",
  "/app/correction.js?v=4.38",
  "/app/camera-option.js?v=4.38",
  "/app/recap.js?v=4.38",
  "/paired-care.js?v=4.38",
  "/activity.js?v=4.38",
  "/app/activity.js?v=4.38",
  "/app/activity-view.js?v=4.38",
  "/activity.css?v=4.38",
  "/nearby.js?v=4.38",
  "/app/nearby.js?v=4.38",
  "/nearby.css?v=4.38",
  "/navigation.css?v=4.38",
  "/navigation.js?v=4.38",
  "/app/menu.js?v=4.38",
  "/wrapped.js?v=4.38",
  "/app/wrapped.js?v=4.38",
  "/app/year-view.js?v=4.38",
  "/app/year-card.js?v=4.38",
  "/annual.css?v=4.38",
  "/duo.css?v=4.38",
  "/app/replay.js?v=4.38",
  "/replay.js?v=4.38",
  "/photo-discovery.js?v=4.38",
  "/app/photo-discovery-view.js?v=4.38",
  "/room-memory.js?v=4.38",
  "/app/room-closet.js?v=4.38",
  "/photos/winnie-stripes-v2.png",
  "/app/room-memory-view.js?v=4.38",
  "/life-timeline.js?v=4.38",
  "/app/life-timeline-view.js?v=4.38",
  "/life-insights.js?v=4.38",
  "/app/life-insights-view.js?v=4.38",
  "/story-album.js?v=4.38",
  "/app/story-album-view.js?v=4.38",
  "/app/photo-picker.js?v=4.38",
  "/app/recollections.js?v=4.38",
  "/calendar.js?v=4.38",
  "/app/calendar-view.js?v=4.38",
  "/travel.js?v=4.38",
  "/travel-map.js?v=4.38",
  "/vendor/leaflet.mjs",
  "/vendor/leaflet.css",
  "/geo/towns-us.json",
  "/geo/atlas.json",
  "/geo/land.json",
  "/geo/cities.json",
  "/lifetime.js?v=4.38",
  "/app/lifetime-view.js?v=4.38",
  "/photo-metadata.js?v=4.38",
  "/photo-fields.js",
  "/vendor/exifr.mjs",
  "/vendor/tz-lookup.mjs",
  "/draft-store.js?v=4.38",
  "/routine.js?v=4.38",
  "/app/supplies-view.js?v=4.38",
  "/care-plans.js?v=4.38",
  "/care-view.js?v=4.38",
  "/places.js?v=4.38",
  "/places-view.js?v=4.38",
  "/",
  "/index.html",
  "/styles.css?v=4.38",
  "/app.js?v=4.38",
  "/app/clicks.js?v=4.38",
  "/app/entries.js?v=4.38",
  "/app/format.js?v=4.38",
  "/app/forms.js?v=4.38",
  "/app/library.js?v=4.38",
  "/app/logging.js?v=4.38",
  "/app/nav.js?v=4.38",
  "/app/photos.js?v=4.38",
  "/app/photo-display.js?v=4.38",
  "/app/services.js?v=4.38",
  "/app/settings.js?v=4.38",
  "/app/change-review.js?v=4.38",
  "/app/state.js?v=4.38",
  "/app/today.js?v=4.38",
  "/app/weather.js?v=4.38",
  "/app/memories-view.js?v=4.38",
  "/memories.js?v=4.38",
  "/pantry.js?v=4.38",
  "/app/pantry-view.js?v=4.38",
  "/photos/brandon-face.png",
  "/photos/kim-face.png",
  "/photos/brandon-pixel.png",
  "/photos/kim-pixel.png",
  "/photos/winnie-room-v3.png",
  "/photos/winnie-harness-v2.png",
  "/app/reaction-picker.js?v=4.38",
  "/app/trainer.js?v=4.38",
  "/app/ui.js?v=4.38",
  "/room.js?v=4.38",
  "/icons.js?v=4.38",
  "/fonts/pixelify-sans-latin.woff2",
  "/fonts/rubik-latin.woff2",
  "/photos/winnie-wall.jpg",
  "/keepsakes.js?v=4.38",
  "/sync.js?v=4.38",
  "/sync-status.js?v=4.38",
  "/insights.js?v=4.38",
  "/insight-view.js?v=4.38",
  "/selection.js?v=4.38",
  "/care-state.js?v=4.38",
  "/auto-place.js?v=4.38",
  "/fridge.js?v=4.38",
  "/fridge-model.js?v=4.38",
  "/photos/winnie-pixel-v2.png",
  "/everyday.js?v=4.38",
  "/vendor/suncalc.js",
  "/manifest.json?v=4.38",
  "/icons/winnie-v2-32.png",
  "/icons/winnie-v2-180.png",
  "/icons/winnie-v2-192.png",
  "/icons/winnie-v2-512.png",
  "/icon-192.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("winnie-") && key !== CACHE)
          await caches.delete(key);
      await self.clients.claim();
      for (const client of await self.clients.matchAll({ type: "window" }))
        client.postMessage({ type: "APP_UPDATED" });
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/.netlify/functions/") ||
    event.request.method !== "GET"
  )
    return;
  // The index and all its modules belong to one install. A network index
  // could point to a newer, incomplete release if connectivity cuts out.
  // Keep this worker pinned until the next complete shell is activated.
  // Unknown requests and household data never enter the offline shell.
  const key = event.request.mode === "navigate" ? "/index.html" : event.request;
  event.respondWith(
    caches
      .match(key, { cacheName: CACHE })
      .catch(() => null)
      .then((response) => response || fetch(event.request)),
  );
});
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let data;
      try {
        data = event.data.json();
      } catch {
        data = {
          title: "Winnie",
          body: "New entry in the shared log",
          url: "/",
        };
      }
      await self.registration.showNotification(data.title, {
        body: data.body,
        icon: "/icons/winnie-v2-192.png",
        badge: "/icon-192.png",
        tag: data.tag,
        data: { url: data.url, eventId: data.eventId },
        renotify: false,
      });
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const data = event.notification.data || {};
      for (const client of await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      })) {
        await client.focus();
        client.postMessage({ type: "OPEN_EVENT", id: data.eventId });
        return;
      }
      const url = new URL(data.url || "/", self.location.origin);
      await self.clients.openWindow(
        url.origin === self.location.origin ? url.href : "/",
      );
    })(),
  );
});
