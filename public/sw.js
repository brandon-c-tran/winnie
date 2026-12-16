// Versioned files are served cache-first: change a file, bump its ?v= tag and CACHE.
const CACHE = "winnie-v4-20261216-zoom";
const SHELL = [
  "/photo-viewer.css?v=4.39",
  "/photo-zoom.js?v=4.39",
  "/app/photo-viewer.js?v=4.39",
  "/entry-history.css?v=4.39",
  "/entry-history.js?v=4.39",
  "/app/entry-history-view.js?v=4.39",
  "/room-art.js?v=4.39",
  "/fetch-play.js?v=4.39",
  "/app/room-design.js?v=4.39",
  "/room-design.css?v=4.39",
  "/routine-times.js?v=4.39",
  "/app/routine-view.js?v=4.39",
  "/journal.js?v=4.39",
  "/app/bay.js?v=4.39",
  "/app/journal-view.js?v=4.39",
  "/history.css?v=4.39",
  "/photo-history.js?v=4.39",
  "/app/photo-history-view.js?v=4.39",
  "/daily-care.css?v=4.39",
  "/care-context.js?v=4.39",
  "/app/meal.js?v=4.39",
  "/app/meal-history.js?v=4.39",
  "/app/med-log.js?v=4.39",
  "/meal-rhythm.js?v=4.39",
  "/app/correction.js?v=4.39",
  "/app/camera-option.js?v=4.39",
  "/app/recap.js?v=4.39",
  "/paired-care.js?v=4.39",
  "/activity.js?v=4.39",
  "/app/activity.js?v=4.39",
  "/app/activity-view.js?v=4.39",
  "/activity.css?v=4.39",
  "/nearby.js?v=4.39",
  "/app/nearby.js?v=4.39",
  "/nearby.css?v=4.39",
  "/navigation.css?v=4.39",
  "/navigation.js?v=4.39",
  "/app/menu.js?v=4.39",
  "/wrapped.js?v=4.39",
  "/app/wrapped.js?v=4.39",
  "/app/year-view.js?v=4.39",
  "/app/year-card.js?v=4.39",
  "/annual.css?v=4.39",
  "/duo.css?v=4.39",
  "/app/replay.js?v=4.39",
  "/replay.js?v=4.39",
  "/photo-discovery.js?v=4.39",
  "/app/photo-discovery-view.js?v=4.39",
  "/room-memory.js?v=4.39",
  "/app/room-closet.js?v=4.39",
  "/photos/winnie-stripes-v2.png",
  "/app/room-memory-view.js?v=4.39",
  "/life-timeline.js?v=4.39",
  "/app/life-timeline-view.js?v=4.39",
  "/life-insights.js?v=4.39",
  "/app/life-insights-view.js?v=4.39",
  "/story-album.js?v=4.39",
  "/app/story-album-view.js?v=4.39",
  "/app/photo-picker.js?v=4.39",
  "/app/recollections.js?v=4.39",
  "/calendar.js?v=4.39",
  "/app/calendar-view.js?v=4.39",
  "/travel.js?v=4.39",
  "/travel-map.js?v=4.39",
  "/vendor/leaflet.mjs",
  "/vendor/leaflet.css",
  "/geo/towns-us.json",
  "/geo/atlas.json",
  "/geo/land.json",
  "/geo/cities.json",
  "/lifetime.js?v=4.39",
  "/app/lifetime-view.js?v=4.39",
  "/photo-metadata.js?v=4.39",
  "/photo-fields.js",
  "/vendor/exifr.mjs",
  "/vendor/tz-lookup.mjs",
  "/draft-store.js?v=4.39",
  "/routine.js?v=4.39",
  "/app/supplies-view.js?v=4.39",
  "/care-plans.js?v=4.39",
  "/care-view.js?v=4.39",
  "/places.js?v=4.39",
  "/places-view.js?v=4.39",
  "/",
  "/index.html",
  "/styles.css?v=4.39",
  "/app.js?v=4.39",
  "/app/clicks.js?v=4.39",
  "/app/entries.js?v=4.39",
  "/app/format.js?v=4.39",
  "/app/forms.js?v=4.39",
  "/app/library.js?v=4.39",
  "/app/logging.js?v=4.39",
  "/app/nav.js?v=4.39",
  "/app/photos.js?v=4.39",
  "/app/photo-display.js?v=4.39",
  "/app/services.js?v=4.39",
  "/app/settings.js?v=4.39",
  "/app/change-review.js?v=4.39",
  "/app/state.js?v=4.39",
  "/app/today.js?v=4.39",
  "/app/weather.js?v=4.39",
  "/app/memories-view.js?v=4.39",
  "/memories.js?v=4.39",
  "/pantry.js?v=4.39",
  "/app/pantry-view.js?v=4.39",
  "/photos/brandon-face.png",
  "/photos/kim-face.png",
  "/photos/brandon-pixel.png",
  "/photos/kim-pixel.png",
  "/photos/winnie-room-v3.png",
  "/photos/winnie-harness-v2.png",
  "/app/reaction-picker.js?v=4.39",
  "/app/trainer.js?v=4.39",
  "/app/ui.js?v=4.39",
  "/room.js?v=4.39",
  "/icons.js?v=4.39",
  "/fonts/pixelify-sans-latin.woff2",
  "/fonts/rubik-latin.woff2",
  "/photos/winnie-wall.jpg",
  "/keepsakes.js?v=4.39",
  "/sync.js?v=4.39",
  "/sync-status.js?v=4.39",
  "/insights.js?v=4.39",
  "/insight-view.js?v=4.39",
  "/selection.js?v=4.39",
  "/care-state.js?v=4.39",
  "/auto-place.js?v=4.39",
  "/fridge.js?v=4.39",
  "/fridge-model.js?v=4.39",
  "/photos/winnie-pixel-v2.png",
  "/everyday.js?v=4.39",
  "/vendor/suncalc.js",
  "/manifest.json?v=4.39",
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
