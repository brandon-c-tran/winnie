// A long album can have years of full-size images. Native loading="lazy"
// only defers decoding after src is assigned. Our IndexedDB and network
// reads happen earlier, so schedule them around the viewport too.
import { photoURLs, sync } from "./services.js?v=4.40";
import { makeExpandable } from "./photo-viewer.js?v=4.40";

const windowSize = 32,
  parallel = 4;
const watched = new Map(),
  loading = new Map(),
  failed = new Map();
let owner;
const observer =
  typeof IntersectionObserver === "function"
    ? new IntersectionObserver(
        (records) => {
          for (const record of records) {
            const item = watched.get(record.target);
            if (item) item.near = record.isIntersecting;
          }
          pump();
        },
        { rootMargin: "450px 0px" },
      )
    : null;

function show(img, item, url) {
  if (img.getAttribute("src") !== url) {
    item.status?.("loading");
    img.src = url;
  }
  if (img.alt !== item.alt) img.alt = item.alt;
}
function trim() {
  if (photoURLs.size <= windowSize) return;
  const keep = new Set();
  for (const [img, item] of watched)
    if (img.isConnected && (item.near || item.priority)) keep.add(item.id);
  for (const [id, url] of photoURLs) {
    if (photoURLs.size <= windowSize) break;
    if (keep.has(id)) continue;
    photoURLs.delete(id);
    for (const [img, item] of watched)
      if (item.id === id) img.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export function cachePhoto(id, blob) {
  const old = photoURLs.get(id);
  const url = URL.createObjectURL(blob);
  photoURLs.set(id, url);
  failed.delete(id);
  for (const [img, item] of watched)
    if (item.id === id && img.isConnected) show(img, item, url);
  if (old) URL.revokeObjectURL(old);
}
export function resetPhotos() {
  owner = null;
  observer?.disconnect();
  for (const img of watched.keys()) img.removeAttribute("src");
  watched.clear();
  loading.clear();
  failed.clear();
  for (const url of photoURLs.values()) URL.revokeObjectURL(url);
  photoURLs.clear();
}

async function load(id) {
  const session = owner;
  loading.set(id, session);
  try {
    const blob = await sync.photo(id);
    if (session === owner && session === sync.session && !photoURLs.has(id))
      cachePhoto(id, blob);
  } catch {
    if (session === owner && session === sync.session)
      failed.set(id, Date.now());
  } finally {
    if (loading.get(id) === session) loading.delete(id);
    pump();
  }
}
function pump() {
  if (!owner || owner !== sync.session) return;
  const todo = new Set();
  for (const [img, item] of watched) {
    if (!img.isConnected) {
      observer?.unobserve(img);
      watched.delete(img);
      continue;
    }
    if (!item.priority && !item.near) continue;
    if (img.closest("[hidden],dialog:not([open])")) continue;
    const { id } = item;
    const cached = photoURLs.get(id);
    if (cached) {
      show(img, item, cached);
    } else if (loading.has(id)) continue;
    else if (failed.has(id) && Date.now() - failed.get(id) < 30000) {
      img.alt = "Photo unavailable. Reconnect to load it.";
      item.status?.("failed");
      const note = img.closest(".year-picture")?.querySelector("small");
      if (note) note.textContent = "Reconnect for photo";
    } else todo.add(id);
  }
  trim();
  for (const id of todo) {
    if (loading.size >= parallel) break;
    void load(id);
  }
}

export function hydratePhotos() {
  if (owner && owner !== sync.session) resetPhotos();
  owner = sync.session;
  if (!owner) return;
  // Keep the first care photos ready on Today, even below the fold.
  let timeline = 0,
    memories = 0,
    detail = 0;
  for (const img of document.querySelectorAll("img[data-photo]")) {
    const id = img.dataset.photo;
    const priority = img.closest("#timeline")
      ? ++timeline <= 3
      : img.closest(".life-photo.lead")
        ? ++memories === 1
        : img.closest("dialog[open]")
          ? ++detail <= 3
          : false;
    const prior = watched.get(img);
    if (prior?.id === id) {
      prior.priority = priority;
      continue;
    }
    const status = makeExpandable(img, () => {
      if (
        owner !== sync.session ||
        !img.isConnected ||
        watched.get(img)?.id !== id
      )
        return;
      failed.delete(id);
      const url = photoURLs.get(id);
      if (url && url === img.src && img.complete && !img.naturalWidth) {
        photoURLs.delete(id);
        URL.revokeObjectURL(url);
      }
      pump();
    });
    watched.set(img, { id, alt: img.alt, priority, near: !observer, status });
    observer?.observe(img);
  }
  pump();
}
window.addEventListener("online", () => {
  failed.clear();
  pump();
});
