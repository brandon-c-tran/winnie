// Versioned files are served cache-first: change a file, bump its ?v= tag and CACHE.
const CACHE = "winnie-v4-20261225-two-clocks-r2";
const SHELL = [
  "/photo-viewer.css?v=4.40",
  "/photo-zoom.js?v=4.40",
  "/app/photo-viewer.js?v=4.40",
  "/entry-history.css?v=4.40",
  "/entry-history.js?v=4.40",
  "/app/entry-history-view.js?v=4.40",
  "/room-art.js?v=4.40",
  "/fetch-play.js?v=4.40",
  "/app/room-design.js?v=4.40",
  "/room-design.css?v=4.40",
  "/routine-times.js?v=4.40",
  "/app/routine-view.js?v=4.40",
  "/journal.js?v=4.40",
  "/app/bay.js?v=4.40",
  "/app/journal-view.js?v=4.40",
  "/history.css?v=4.40",
  "/photo-history.js?v=4.40",
  "/app/photo-history-view.js?v=4.40",
  "/daily-care.css?v=4.40",
  "/care-context.js?v=4.40",
  "/app/meal.js?v=4.40",
  "/app/meal-history.js?v=4.40",
  "/app/med-log.js?v=4.40",
  "/meal-rhythm.js?v=4.40",
  "/app/correction.js?v=4.40",
  "/app/camera-option.js?v=4.40",
  "/app/recap.js?v=4.40",
  "/paired-care.js?v=4.40",
  "/activity.js?v=4.40",
  "/app/activity.js?v=4.40",
  "/app/activity-view.js?v=4.40",
  "/activity.css?v=4.40",
  "/nearby.js?v=4.40",
  "/app/nearby.js?v=4.40",
  "/nearby.css?v=4.40",
  "/navigation.css?v=4.40",
  "/navigation.js?v=4.40",
  "/app/menu.js?v=4.40",
  "/log-summary.js?v=4.40",
  "/wrapped.js?v=4.40",
  "/app/wrapped.js?v=4.40",
  "/app/year-view.js?v=4.40",
  "/app/year-details.js?v=4.40",
  "/app/year-scene.js?v=4.40",
  "/app/year-player.js?v=4.40",
  "/year-reader.css?v=4.40",
  "/app/year-card.js?v=4.40",
  "/annual.css?v=4.40",
  "/duo.css?v=4.40",
  "/app/replay.js?v=4.40",
  "/replay.js?v=4.40",
  "/photo-discovery.js?v=4.40",
  "/app/photo-discovery-view.js?v=4.40",
  "/room-memory.js?v=4.40",
  "/app/room-closet.js?v=4.40",
  "/photos/winnie-stripes-v2.png",
  "/app/room-memory-view.js?v=4.40",
  "/life-timeline.js?v=4.40",
  "/app/life-timeline-view.js?v=4.40",
  "/life-insights.js?v=4.40",
  "/app/life-insights-view.js?v=4.40",
  "/app/month-reader.js?v=4.40",
  "/app/compare-view.js?v=4.40",
  "/story-album.js?v=4.40",
  "/app/story-album-view.js?v=4.40",
  "/app/photo-picker.js?v=4.40",
  "/app/recollections.js?v=4.40",
  "/calendar.js?v=4.40",
  "/app/calendar-view.js?v=4.40",
  "/travel.js?v=4.40",
  "/travel-map.js?v=4.40",
  "/vendor/leaflet.mjs",
  "/vendor/leaflet.css",
  "/geo/towns-us.json",
  "/geo/atlas.json",
  "/geo/land.json",
  "/geo/cities.json",
  "/lifetime.js?v=4.40",
  "/app/lifetime-view.js?v=4.40",
  "/photo-metadata.js?v=4.40",
  "/photo-fields.js",
  "/vendor/exifr.mjs",
  "/vendor/tz-lookup.mjs",
  "/draft-store.js?v=4.40",
  "/routine.js?v=4.40",
  "/app/supplies-view.js?v=4.40",
  "/care-plans.js?v=4.40",
  "/care-view.js?v=4.40",
  "/places.js?v=4.40",
  "/places-view.js?v=4.40",
  "/",
  "/index.html",
  "/styles.css?v=4.40",
  "/app.js?v=4.40",
  "/app/clicks.js?v=4.40",
  "/app/entries.js?v=4.40",
  "/app/format.js?v=4.40",
  "/app/forms.js?v=4.40",
  "/app/library.js?v=4.40",
  "/app/logging.js?v=4.40",
  "/app/nav.js?v=4.40",
  "/app/photos.js?v=4.40",
  "/app/photo-display.js?v=4.40",
  "/app/services.js?v=4.40",
  "/app/settings.js?v=4.40",
  "/app/change-review.js?v=4.40",
  "/app/state.js?v=4.40",
  "/app/today.js?v=4.40",
  "/app/weather.js?v=4.40",
  "/app/memories-view.js?v=4.40",
  "/memories.js?v=4.40",
  "/pantry.js?v=4.40",
  "/app/pantry-view.js?v=4.40",
  "/photos/brandon-face.png",
  "/photos/kim-face.png",
  "/photos/brandon-pixel.png",
  "/photos/kim-pixel.png",
  "/photos/winnie-room-v3.png",
  "/photos/winnie-harness-v2.png",
  "/app/reaction-picker.js?v=4.40",
  "/app/trainer.js?v=4.40",
  "/app/ui.js?v=4.40",
  "/room.js?v=4.40",
  "/icons.js?v=4.40",
  "/fonts/pixelify-sans-latin.woff2",
  "/fonts/rubik-latin.woff2",
  "/photos/winnie-wall.jpg",
  "/keepsakes.js?v=4.40",
  "/snapshot.js?v=4.40",
  "/zip.js?v=4.40",
  "/family-copy.js?v=4.40",
  "/app/family-copy.js?v=4.40",
  "/app/recovery-view.js?v=4.40",
  "/sync.js?v=4.40",
  "/sync-status.js?v=4.40",
  "/clocks.css?v=4.40",
  "/app/clocks.js?v=4.40",
  "/app/time-field.js?v=4.40",
  "/time-zone.js?v=4.40",
  "/insights.js?v=4.40",
  "/insight-view.js?v=4.40",
  "/recent-chart.js?v=4.40",
  "/recent.js?v=4.40",
  "/app/recent-view.js?v=4.40",
  "/app/insight-source.js?v=4.40",
  "/insight-reader.css?v=4.40",
  "/selection.js?v=4.40",
  "/care-state.js?v=4.40",
  "/auto-place.js?v=4.40",
  "/fridge.js?v=4.40",
  "/fridge-model.js?v=4.40",
  "/photos/winnie-pixel-v2.png",
  "/everyday.js?v=4.40",
  "/vendor/suncalc.js",
  "/manifest.json?v=4.40",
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
