// Versioned files are served cache-first: change a file, bump its ?v= tag and CACHE.
const CACHE = "winnie-v4-20261227-readable-r2";
const SHELL = [
  "/photo-viewer.css?v=4.41",
  "/photo-zoom.js?v=4.41",
  "/app/photo-viewer.js?v=4.41",
  "/entry-history.css?v=4.41",
  "/entry-history.js?v=4.41",
  "/app/entry-history-view.js?v=4.41",
  "/room-art.js?v=4.41",
  "/fetch-play.js?v=4.41",
  "/app/room-design.js?v=4.41",
  "/room-design.css?v=4.41",
  "/routine-times.js?v=4.41",
  "/app/routine-view.js?v=4.41",
  "/journal.js?v=4.41",
  "/app/bay.js?v=4.41",
  "/app/journal-view.js?v=4.41",
  "/history.css?v=4.41",
  "/photo-history.js?v=4.41",
  "/app/photo-history-view.js?v=4.41",
  "/daily-care.css?v=4.41",
  "/care-context.js?v=4.41",
  "/app/meal.js?v=4.41",
  "/app/meal-history.js?v=4.41",
  "/app/med-log.js?v=4.41",
  "/meal-rhythm.js?v=4.41",
  "/app/correction.js?v=4.41",
  "/app/camera-option.js?v=4.41",
  "/app/recap.js?v=4.41",
  "/paired-care.js?v=4.41",
  "/activity.js?v=4.41",
  "/app/activity.js?v=4.41",
  "/app/activity-view.js?v=4.41",
  "/activity.css?v=4.41",
  "/nearby.js?v=4.41",
  "/app/nearby.js?v=4.41",
  "/nearby.css?v=4.41",
  "/navigation.css?v=4.41",
  "/navigation.js?v=4.41",
  "/app/menu.js?v=4.41",
  "/log-summary.js?v=4.41",
  "/wrapped.js?v=4.41",
  "/app/wrapped.js?v=4.41",
  "/app/year-view.js?v=4.41",
  "/app/year-details.js?v=4.41",
  "/app/year-scene.js?v=4.41",
  "/app/year-player.js?v=4.41",
  "/year-reader.css?v=4.41",
  "/app/year-card.js?v=4.41",
  "/annual.css?v=4.41",
  "/duo.css?v=4.41",
  "/app/replay.js?v=4.41",
  "/replay.js?v=4.41",
  "/photo-discovery.js?v=4.41",
  "/app/photo-discovery-view.js?v=4.41",
  "/room-memory.js?v=4.41",
  "/app/room-closet.js?v=4.41",
  "/photos/winnie-stripes-v2.png",
  "/app/room-memory-view.js?v=4.41",
  "/life-timeline.js?v=4.41",
  "/app/life-timeline-view.js?v=4.41",
  "/life-insights.js?v=4.41",
  "/app/life-insights-view.js?v=4.41",
  "/app/month-reader.js?v=4.41",
  "/app/compare-view.js?v=4.41",
  "/story-album.js?v=4.41",
  "/app/story-album-view.js?v=4.41",
  "/app/photo-picker.js?v=4.41",
  "/app/recollections.js?v=4.41",
  "/calendar.js?v=4.41",
  "/app/calendar-view.js?v=4.41",
  "/travel.js?v=4.41",
  "/travel-map.js?v=4.41",
  "/vendor/leaflet.mjs",
  "/vendor/leaflet.css",
  "/geo/towns-us.json",
  "/geo/atlas.json",
  "/geo/land.json",
  "/geo/cities.json",
  "/lifetime.js?v=4.41",
  "/app/lifetime-view.js?v=4.41",
  "/photo-metadata.js?v=4.41",
  "/photo-fields.js",
  "/vendor/exifr.mjs",
  "/vendor/tz-lookup.mjs",
  "/draft-store.js?v=4.41",
  "/routine.js?v=4.41",
  "/app/supplies-view.js?v=4.41",
  "/care-plans.js?v=4.41",
  "/care-view.js?v=4.41",
  "/places.js?v=4.41",
  "/places-view.js?v=4.41",
  "/",
  "/index.html",
  "/styles.css?v=4.41",
  "/app.js?v=4.41",
  "/app/clicks.js?v=4.41",
  "/app/entries.js?v=4.41",
  "/app/format.js?v=4.41",
  "/app/forms.js?v=4.41",
  "/app/library.js?v=4.41",
  "/app/logging.js?v=4.41",
  "/app/nav.js?v=4.41",
  "/app/photos.js?v=4.41",
  "/app/photo-display.js?v=4.41",
  "/app/services.js?v=4.41",
  "/app/settings.js?v=4.41",
  "/app/change-review.js?v=4.41",
  "/app/state.js?v=4.41",
  "/app/today.js?v=4.41",
  "/app/weather.js?v=4.41",
  "/app/memories-view.js?v=4.41",
  "/memories.js?v=4.41",
  "/pantry.js?v=4.41",
  "/app/pantry-view.js?v=4.41",
  "/photos/brandon-face.png",
  "/photos/kim-face.png",
  "/photos/brandon-pixel.png",
  "/photos/kim-pixel.png",
  "/photos/winnie-room-v3.png",
  "/photos/winnie-harness-v2.png",
  "/app/reaction-picker.js?v=4.41",
  "/app/trainer.js?v=4.41",
  "/app/ui.js?v=4.41",
  "/room.js?v=4.41",
  "/icons.js?v=4.41",
  "/fonts/pixelify-sans-latin.woff2",
  "/fonts/rubik-latin.woff2",
  "/photos/winnie-wall.jpg",
  "/keepsakes.js?v=4.41",
  "/snapshot.js?v=4.41",
  "/zip.js?v=4.41",
  "/family-copy.js?v=4.41",
  "/app/family-copy.js?v=4.41",
  "/app/recovery-view.js?v=4.41",
  "/sync.js?v=4.41",
  "/sync-status.js?v=4.41",
  "/clocks.css?v=4.41",
  "/app/clocks.js?v=4.41",
  "/app/time-field.js?v=4.41",
  "/time-zone.js?v=4.41",
  "/insights.js?v=4.41",
  "/insight-view.js?v=4.41",
  "/recent-chart.js?v=4.41",
  "/recent.js?v=4.41",
  "/app/recent-view.js?v=4.41",
  "/app/insight-source.js?v=4.41",
  "/insight-reader.css?v=4.41",
  "/selection.js?v=4.41",
  "/care-state.js?v=4.41",
  "/auto-place.js?v=4.41",
  "/fridge.js?v=4.41",
  "/fridge-model.js?v=4.41",
  "/photos/winnie-pixel-v2.png",
  "/everyday.js?v=4.41",
  "/vendor/suncalc.js",
  "/manifest.json?v=4.41",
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
      // The receiving phone can be several hours (or a day) away. Older
      // queued messages have no instant, so keep their original text.
      if (Number.isFinite(data.occurredAt) && data.dateLabel && data.body?.endsWith(data.dateLabel)) {
        const stamp = new Date(data.occurredAt).toLocaleString("en-US", {
          month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
        });
        data.body = data.body.slice(0, -data.dateLabel.length) + stamp;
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
