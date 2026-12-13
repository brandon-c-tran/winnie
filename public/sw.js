// Versioned files are served cache-first: change a file, bump its ?v= tag and CACHE.
const CACHE = "winnie-v4-20261213-daily-care";
const SHELL = [
  "/daily-care.css?v=4.35",
  "/care-context.js?v=4.35",
  "/app/meal.js?v=4.35",
  "/app/meal-history.js?v=4.35",
  "/app/med-log.js?v=4.35",
  "/meal-rhythm.js?v=4.35",
  "/app/correction.js?v=4.35",
  "/app/camera-option.js?v=4.35",
  "/app/recap.js?v=4.35",
  "/paired-care.js?v=4.35",
  "/activity.js?v=4.35",
  "/app/activity.js?v=4.35",
  "/app/activity-view.js?v=4.35",
  "/activity.css?v=4.35",
  "/nearby.js?v=4.35",
  "/app/nearby.js?v=4.35",
  "/nearby.css?v=4.35",
  "/navigation.css?v=4.35",
  "/navigation.js?v=4.35",
  "/app/menu.js?v=4.35",
  "/wrapped.js?v=4.35",
  "/app/wrapped.js?v=4.35",
  "/app/year-view.js?v=4.35",
  "/app/year-card.js?v=4.35",
  "/annual.css?v=4.35",
  "/duo.css?v=4.35",
  "/app/replay.js?v=4.35",
  "/replay.js?v=4.35",
  "/photo-discovery.js?v=4.35",
  "/app/photo-discovery-view.js?v=4.35",
  "/room-memory.js?v=4.35",
  "/app/room-closet.js?v=4.35",
  "/photos/winnie-stripes-v2.png",
  "/app/room-memory-view.js?v=4.35",
  "/life-timeline.js?v=4.35",
  "/app/life-timeline-view.js?v=4.35",
  "/life-insights.js?v=4.35",
  "/app/life-insights-view.js?v=4.35",
  "/story-album.js?v=4.35",
  "/app/story-album-view.js?v=4.35",
  "/app/photo-picker.js?v=4.35",
  "/app/recollections.js?v=4.35",
  "/calendar.js?v=4.35",
  "/app/calendar-view.js?v=4.35",
  "/travel.js?v=4.35",
  "/travel-map.js?v=4.35",
  "/vendor/leaflet.mjs",
  "/vendor/leaflet.css",
  "/geo/towns-us.json",
  "/geo/atlas.json",
  "/geo/land.json",
  "/geo/cities.json",
  "/lifetime.js?v=4.35",
  "/app/lifetime-view.js?v=4.35",
  "/photo-metadata.js?v=4.35",
  "/photo-fields.js",
  "/vendor/exifr.mjs",
  "/vendor/tz-lookup.mjs",
  "/draft-store.js?v=4.35",
  "/routine.js?v=4.35",
  "/app/supplies-view.js?v=4.35",
  "/care-plans.js?v=4.35",
  "/care-view.js?v=4.35",
  "/places.js?v=4.35",
  "/places-view.js?v=4.35",
  "/",
  "/index.html",
  "/styles.css?v=4.35",
  "/app.js?v=4.35",
  "/app/clicks.js?v=4.35",
  "/app/entries.js?v=4.35",
  "/app/format.js?v=4.35",
  "/app/forms.js?v=4.35",
  "/app/library.js?v=4.35",
  "/app/logging.js?v=4.35",
  "/app/nav.js?v=4.35",
  "/app/photos.js?v=4.35",
  "/app/photo-display.js?v=4.35",
  "/app/services.js?v=4.35",
  "/app/settings.js?v=4.35",
  "/app/change-review.js?v=4.35",
  "/app/state.js?v=4.35",
  "/app/today.js?v=4.35",
  "/app/weather.js?v=4.35",
  "/app/memories-view.js?v=4.35",
  "/memories.js?v=4.35",
  "/pantry.js?v=4.35",
  "/app/pantry-view.js?v=4.35",
  "/photos/brandon-face.png",
  "/photos/kim-face.png",
  "/photos/brandon-pixel.png",
  "/photos/kim-pixel.png",
  "/photos/winnie-room-v3.png",
  "/photos/winnie-harness-v2.png",
  "/app/reaction-picker.js?v=4.35",
  "/app/trainer.js?v=4.35",
  "/app/ui.js?v=4.35",
  "/room.js?v=4.35",
  "/icons.js?v=4.35",
  "/fonts/pixelify-sans-latin.woff2",
  "/fonts/rubik-latin.woff2",
  "/photos/winnie-wall.jpg",
  "/keepsakes.js?v=4.35",
  "/sync.js?v=4.35",
  "/insights.js?v=4.35",
  "/insight-view.js?v=4.35",
  "/selection.js?v=4.35",
  "/care-state.js?v=4.35",
  "/auto-place.js?v=4.35",
  "/fridge.js?v=4.35",
  "/fridge-model.js?v=4.35",
  "/photos/winnie-pixel-v2.png",
  "/everyday.js?v=4.35",
  "/vendor/suncalc.js",
  "/manifest.json?v=4.35",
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
  if (event.request.mode === "navigate") {
    // Open instantly from cache; refresh the shell in the background. A new
    // deploy changes CACHE, and the page reloads itself on APP_UPDATED.
    const network = fetch(event.request).then(async (response) => {
      if (response.ok)
        await (await caches.open(CACHE)).put("/index.html", response.clone());
      return response;
    });
    event.waitUntil(network.catch(() => {}));
    event.respondWith(
      caches
        .match("/index.html")
        .then((cached) => cached || network)
        .catch(() => network),
    );
    return;
  }
  if (/\.(js|css)$/.test(url.pathname) && !url.search) {
    // Unversioned module imports (vendor files): cache first, refresh in the background.
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const network = fetch(event.request).then(async (response) => {
          if (response.ok)
            await (await caches.open(CACHE)).put(event.request, response.clone());
          return response;
        });
        event.waitUntil(network.catch(() => {}));
        return cached || network;
      }),
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ||
        fetch(event.request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE).then((c) => c.put(event.request, copy)),
            );
          }
          return response;
        }),
    ),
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
