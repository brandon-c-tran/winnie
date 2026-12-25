import { bindTimeField, zoneOptions } from "./time-field.js?v=4.40";
import { readPhotoMetadata, captureInstant, wallTime } from '../photo-metadata.js?v=4.40';
import { cityFor, cityLabel, loadCities } from '../places.js?v=4.40';
// Photo picking, resizing, and saving.
import { careStamp, hasClock, recentPhotoTargets, samePhotoTarget } from "../care-context.js?v=4.40";
import { $, clock, dateLabel, esc, person, uid } from "./format.js?v=4.40";
import {
  closeDialog,
  openDialog,
  safe,
  toast,
  retainDialogDraft,
  resumeDialogDraft,
  markDialogDirty,
  draftFields,
  applyDraftFields,
  persistDialogDraft,
} from "./ui.js?v=4.40";
import { isCarePhoto } from "../keepsakes.js?v=4.40";
import { entryHistory } from "../entry-history.js?v=4.40";
import { compareLog } from "./photo-history-view.js?v=4.40";
import { cachePhoto } from "./photo-display.js?v=4.40";
import { cameraOption } from "./camera-option.js?v=4.40";
import { track } from "./activity.js?v=4.40";
import { autoPlaceEnabled, facts, sync, photoURLs } from "./services.js?v=4.40";
import { detail, eventLabel, hydratePhotos, refreshOpenEntry } from "./entries.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { render } from "./today.js?v=4.40";
import { state } from "./state.js?v=4.40";

// The photo composer owns its previews; they never enter the shared log before Save.
let draft = null;
function clearDraft() {
  draft?.items.forEach((item) => URL.revokeObjectURL(item.url));
  draft = null;
}

// Keep album drafts and care evidence separate. The quick path is only
// offered from an empty Today composer, before picking or typing anything.
import { clocks, labelDay } from "../time-zone.js?v=4.40";
function recentCarePhotos(form, current) {
  const session = sync.session;
  const targets = recentPhotoTargets(facts(), session.person, Date.now());
  if (!targets.length) return;
  const area = document.createElement("section");
  area.id = "photo-recent-care";
  area.innerHTML = `<h3>Attach to a recent log</h3>
 ${targets
   .map(
     (e) => `<button type="button" data-photo-recent="${esc(e.id)}">
 <span class="sq" style="--c:var(--poop)">${icon("poop", "ic sm")}</span>
 <span><b>Poop</b><small>${esc(careStamp(e, Date.now(), !!clocks.other))}</small>
 <small>Logged by ${esc(person(e.loggedBy))}</small></span>
 <strong>Choose</strong>${icon("right", "ic sm")}</button>`,
   )
   .join("")}
 <p class="fine">Saved in Care photos. Use Keep in Winnie to add one to memories.</p>`;
  form.querySelector("#photo-draft-status").after(area);
  form.addEventListener("input", () => area.remove(), { once: true });
  area.onclick = (event) => {
    const id = event.target.closest("[data-photo-recent]")?.dataset.photoRecent;
    if (
      !id ||
      session !== sync.session ||
      draft !== current ||
      current.busy ||
      current.preparing ||
      current.items.length ||
      form.elements.note.value
    )
      return;
    const original = targets.find((e) => e.id === id);
    const row = recentPhotoTargets(facts(), session.person, Date.now()).find(
      (e) => e.id === id,
    );
    if (!samePhotoTarget(original, row)) {
      area.remove();
      $("form-error").textContent =
        "That log changed. Open it from Today to check the latest entry.";
      return;
    }
    clearDraft();
    detail(id, { label: "Back to photos", open: () => addPhotos() });
    choosePhoto(id, false, null, original);
  };
}
export function addPhotos(care = false, restored = null) {
  if (!care && !restored && resumeDialogDraft("photos:" + sync.session?.home))
    return;
  if (care) {
    openDialog(
      `<h2 id="dialog-title">Attach to care entry</h2><label class="search-box"><span class="sr-only">Find care entry</span><input id="attach-search" type="search" placeholder="Search date, caregiver, food or type"></label><div id="attach-entries" class="attach-entries"></div><button class="text-button" data-act="earlier">Add a care entry</button><p id="form-error" class="error" role="alert"></p>`,
    );
    const list = $("attach-entries");
    let limit = 40,
      visible = [];
    const show = () => {
      const query = $("attach-search").value.trim().toLowerCase();
      const entries = facts().filter(
        (e) =>
          isCarePhoto(e) &&
          e.time <= Date.now() &&
          (!query ||
            `${eventLabel(e)} ${dateLabel(e.time)} ${person(e.loggedBy)} ${e.note || ""} ${(e.foods || []).join(" ")}`
              .toLowerCase()
              .includes(query)),
      );
      visible = entries.slice(0, limit);
      list.innerHTML =
        visible
          .map(
            (e) =>
              `<button class="attach-entry" data-attach-entry="${esc(e.id)}"><span><strong>${esc(eventLabel(e))}</strong>${person(e.loggedBy) ? `<small>Logged by ${esc(person(e.loggedBy))}</small>` : ""}
              <small>${!e.photos?.length ? "No photo" : e.photos.length === 1 ? "1 photo" : e.photos.length + " photos"}</small>
              ${e.note ? `<span>${esc(e.note)}</span>` : ""}</span><span class="entry-time"><small>${esc(dateLabel(e.time))}</small> ${hasClock(e) ? (e.time_precision === "approx" ? "About " : "") + clock(e.time) : "Time unknown"}</span></button>`,
          )
          .join("") || '<p class="fine">No matching care entries.</p>';
      if (entries.length > limit)
        list.insertAdjacentHTML(
          "beforeend",
          '<button class="text-button" id="attach-more">Show more entries</button>',
        );
    };
    list.onclick = (event) => {
      const b = event.target.closest("button");
      if (!b) return;
      if (b.id === "attach-more") {
        const first = limit;
        limit += 40;
        show();
        list.children[first]?.focus();
        return;
      }
      const id = b.dataset.attachEntry;
      const original = visible.find((e) => e.id === id);
      if (
        !samePhotoTarget(
          original,
          facts().find((e) => e.id === id),
        )
      ) {
        show();
        $("form-error").textContent =
          "The shared entry changed. Check the updated list.";
        return;
      }
      detail(id);
      choosePhoto(id, false, null, original);
    };
    $("attach-search").oninput = () => {
      limit = 40;
      show();
    };
    show();
    return;
  }
  openDialog(
    `<h2 id="dialog-title">Add photos</h2><form id="photo-composer"><div class="photo-composer-pick"><button type="button" class="primary" data-album-library>${icon("photo", "ic sm")} Choose photos</button><button type="button" class="secondary" data-album-camera>Take photo</button></div><div id="photo-draft" class="photo-draft"></div><p id="photo-draft-status" class="fine" role="status">No photos selected</p><label>Caption <span class="fine">(optional)</span><textarea name="note" maxlength="10000" placeholder="Add a caption"></textarea></label><p class="fine">Add up to 100 photos at a time. Each keeps its own date and place; photos already in Winnie are skipped.</p><p id="form-error" class="error" role="alert"></p><div class="button-row"><button class="primary" type="submit" disabled>Save photos</button><button type="button" class="secondary" data-act="close">Cancel</button></div></form>`,
  );
  draft = {
    id: restored?.id || uid(),
    items: (restored?.items || []).map((item) => ({
      ...item,
      id: item.id || (restored?.saved ? restored.id : uid()),
      photoId: item.photoId || uid(),
      metadata: item.metadata || {wall: restored?.fields?.time || "", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, origin: "manual"},
      url: URL.createObjectURL(item.blob),
    })),
    saved: restored?.saved || false,
    shown: 12,
    completed: restored?.completed || 0,
    busy: false,
  };
  const current = draft;
  const composer = $("photo-composer");
  applyDraftFields(composer, restored?.fields);
  retainDialogDraft(
    "photos:" + sync.session?.home,
    () => {
      draft = current;
      renderDraft();
    },
    () => {
      current.items.forEach((item) => URL.revokeObjectURL(item.url));
      current.items = [];
      if (draft === current) draft = null;
    },
    () => ({
      kind: "photos",
      id: current.id,
      saved: current.saved,
      completed: current.completed,
      items: current.items.map(({url: _url, ...item}) => item),
      fields: draftFields(composer),
    }),
  );
  composer.elements.note.disabled = current.saved;
  if(state.tab==="today" && !restored)recentCarePhotos(composer,current);

  renderDraft();
  $("photo-composer").onsubmit = safe(async (event) => {
    event.preventDefault();
    if (current.busy || current.preparing || !current.items.length) return;
    current.busy = true;
    current.pauseRequested = false;
    const form = event.target;
    // A resumed batch locks the caption, so FormData would omit this disabled field.
    const caption = form.elements.note.value.trim();
    form
      .querySelectorAll("button, input, select, textarea")
      .forEach((el) => (el.disabled = true));
    const pause = document.createElement('button');
    pause.type='button';pause.className='secondary';pause.textContent='Pause import';
    pause.onclick=()=>{current.pauseRequested=true;pause.disabled=true;pause.textContent='Pausing…';};
    form.append(pause);
    try {
      // Validate the whole batch before creating any records.
      for (const item of current.items) {
        const m = item.metadata;
        const time=captureInstant(m);
        if (!Number.isFinite(time) || time>Date.now()+60000) {
          const index=current.items.indexOf(item);
          current.shown=Math.max(current.shown || 12,index+1);
          m.capturedAt=null;
          throw Error("Check the date and time zone for photo "+(index+1)+". If the hour repeats, pick the first or second time.");
        }
        m.capturedAt=time;
      }
      await persistDialogDraft();
      while (current.items.length && !current.pauseRequested) {
        const item = current.items[0], m = item.metadata;
        if (!sync.view().events.some(e => e.id === item.id)) {
          await sync.enqueue('create', item.id, {
            type: 'moment', time: m.capturedAt, note: caption,
            who: 'us', tags: [], timezone: m.timezone || 'UTC', retroactive: true,
            location: m.location || '',
            ...(m.pin ? {placePin: {...m.pin, accuracy: 0, capturedAt: m.capturedAt}} : {}),
          });
        }
        current.saved = true;
        await persistDialogDraft();
        await sync.addPhoto(item.id, item.blob, m, item.photoId);
        current.completed++;
        current.items.shift();
        URL.revokeObjectURL(item.url);
        await persistDialogDraft();
        if ($('photo-draft-status')) $('photo-draft-status').textContent=`${current.completed} saved on this device. ${current.items.length} remaining.`;
      }
      if (!current.items.length) {
        if (form.isConnected) closeDialog();
        clearDraft();
      }
      render();
      toast(current.items.length ? 'Import paused. Resume with Save photos.' : 'Photos saved on this device. Uploads continue while Winnie is open and online.');
    } finally {
      pause.remove();
      current.busy = false;
      if (form.isConnected) {
        form
          .querySelectorAll("button, input, select, textarea")
          .forEach((el) => (el.disabled = false));
        // A retry finishes attachments to the same saved entry.
        form.elements.note.disabled = current.saved;

        renderDraft();
      }
    }
  });
}
document.addEventListener("winnie:resume-draft", ({ detail: data }) => {
  if (data?.kind === "photos") addPhotos(false, data);
});
function photoZoneChoices(m) {
  return zoneOptions(m.timezone,[["",m.offset ? "Camera offset "+m.offset : "Choose time zone"]]);
}

function bindPhotoTime(wall,zone,m,changed) {
  zone.value=m.timezone || "";
  const field=bindTimeField(wall,()=>zone.value,{initial:m.capturedAt,cameraOffset:m.offset});
  function update() {
    const original=m.capturedAt;
    if (m.timezone===zone.value && m.wall===wall.value && captureInstant(m)===original &&
        Math.floor(original/60000)*60000===field.read()) return;
    m.wall=wall.value;
    m.timezone=zone.value;
    const at=field.read();
    m.capturedAt=Number.isFinite(at)?at:null;
    m.origin="manual";
    changed?.();
  }
  zone.addEventListener("input",()=>{
    field.refresh(m.capturedAt);
    update();
  });
  wall.addEventListener("input",update);
  wall.addEventListener("change",update);
  return update;
}
function renderDraft() {
  if (!draft || !$("photo-draft")) return;
  if (draft.items.length || draft.busy) $("photo-recent-care")?.remove();
  if ($("photo-recent-care")) $("photo-recent-care").hidden=!!draft.preparing;
  $('photo-draft').innerHTML = draft.items.slice(0,draft.shown || 12).map((item, index) => {
    const m = item.metadata;
    return `<figure class="photo-import-row"><img src="${item.url}" alt="Selected photo ${index+1}"><figcaption><div class="photo-import-summary"><strong>${m.wall ? esc(labelDay(m.wall.slice(0,10))) : "Date needed"}</strong><span>${esc(m.location || (m.pin ? "Photo location saved" : "No location in this photo"))}</span></div><details ${!m.capturedAt ? "open" : ""}><summary>Date & place</summary>
      <label>Date taken<input data-photo-field="wall" data-index="${index}" type="datetime-local" value="${esc(m.wall)}" required></label>
      <label>Time zone<select data-photo-field="timezone" data-index="${index}" ${m.offset ? "" : "required"}>${photoZoneChoices(m)}</select></label>
      <label>Place <span class="fine">(optional)</span><input data-photo-field="location" data-index="${index}" value="${esc(m.location || '')}" maxlength="200" placeholder="Name a place"></label>
      <p class="fine">${m.origin === 'missing' ? 'No capture date in this file. Add the date you took it.' : m.origin === 'exif-gps-zone' ? 'Camera date. Time zone estimated from photo location.' : m.origin === 'exif-offset' ? 'Date and offset from camera.' : m.origin === 'camera' ? 'Taken now.' : 'Check date and time zone.'}</p>
      ${m.pin ? `<button type="button" class="text-button" data-remove-photo-pin="${index}">Remove photo location</button>` : '<p class="fine">No GPS location saved.</p>'}
      </details><button type="button" class="text-button" data-remove-draft="${index}" aria-label="Remove selected photo ${index+1}">Remove photo</button></figcaption></figure>`;
  }).join('') + (draft.items.length>(draft.shown || 12)?'<button type="button" class="text-button" data-more-draft>Review more photos</button>':'');
  $("photo-draft").querySelectorAll(".photo-import-row").forEach((row,index)=>{
    const m=draft.items[index].metadata;
    bindPhotoTime(row.querySelector("[data-photo-field=wall]"),row.querySelector("[data-photo-field=timezone]"),m,()=>{
      row.querySelector(".photo-import-summary strong").textContent=m.wall ? labelDay(m.wall.slice(0,10)) : "Date needed";
      markDialogDirty();
    });
  });
  $("photo-draft-status").textContent =
    `${draft.preparing ? 'Preparing photos… ' : ''}${draft.items.length} ${draft.items.length === 1 ? "photo" : "photos"} selected${draft.completed ? `. ${draft.completed} already saved on this device.` : ''}`;
  $("photo-composer").querySelector('[type="submit"]').disabled =
    !draft.items.length || draft.busy || draft.preparing;
  $("photo-composer")
    .querySelectorAll(
      "[data-album-library], [data-album-camera], [data-remove-draft]",
    )
    .forEach((button) => (button.disabled = draft.busy || draft.preparing));
}
document.addEventListener('input', event => {
  const input = event.target.closest('[data-photo-field]');
  if (!input || !draft || draft.busy) return;
  const item = draft.items[Number(input.dataset.index)];
  if (input.dataset.photoField !== "location") return;
  item.metadata.location = input.value;
  markDialogDirty();
});
document.addEventListener("click", (event) => {
  const b = event.target.closest("button");
  if (!b) return;
  if (b.hasAttribute('data-more-draft') && draft && !draft.busy) { draft.shown=(draft.shown||12)+12;renderDraft(); }
  if (b.hasAttribute("data-remove-photo-pin") && draft && !draft.busy) {
    const m = draft.items[Number(b.dataset.removePhotoPin)].metadata;
    m.pin = null; m.location = ""; markDialogDirty(); renderDraft();
  }
  if (b.hasAttribute("data-album-library")) choosePhoto("album");
  if (b.hasAttribute("data-album-camera")) choosePhoto("album", true);
  if (b.hasAttribute("data-remove-draft") && draft && !draft.busy) {
    const [item] = draft.items.splice(Number(b.dataset.removeDraft), 1);
    if (item) URL.revokeObjectURL(item.url);
    markDialogDirty();
    renderDraft();
  }
});

document.addEventListener('click', safe(async event => {
  const b=event.target.closest('button');
  if(b?.dataset.reviewNote) {
    const e=facts().find(e=>e.id===b.dataset.reviewNote);
    if(!e)return;
    await sync.enqueue('edit',e.id,{provenance:{...e.provenance,reviewed:true},tags:(e.tags||[]).filter(t=>t!=='needs-review')});
    detail(e.id);toast('Source question marked reviewed');
  }
  if(!b?.dataset.editPhotoMeta)return;
  const e=facts().find(e=>e.id===b.dataset.id), p=e?.photos?.find(p=>p.id===b.dataset.editPhotoMeta);
  if(!p)return;
  const m={...(p.metadata || {})};
  m.timezone=m.timezone || (m.offset?"":e.timezone || "America/Los_Angeles");
  m.wall=m.wall || wallTime(m.capturedAt || e.time,m.timezone || clocks.zone);
  m.capturedAt=m.capturedAt || e.time;
  openDialog(`<h2 id="dialog-title">Photo date & place</h2><form id="photo-metadata-form"><label>Date taken<input name="wall" type="datetime-local" value="${esc(m.wall)}" required></label><label>Time zone<select name="zone" ${m.offset?"":"required"}>${photoZoneChoices(m)}</select></label><label>Place<input name="location" value="${esc(m.location || e.location || '')}" maxlength="200"></label>${m.pin ? '<label class="check"><input type="checkbox" name="removePin">Remove photo GPS location</label>':''}<p class="fine">This changes the photo’s place in Memories. The care entry keeps its own time.</p><p id="form-error" class="error" role="alert"></p><div class="button-row"><button class="primary">Save details</button><button type="button" class="secondary" data-act="close">Cancel</button></div></form>`);
  const form=$("photo-metadata-form");
  const update=bindPhotoTime(form.elements.wall,form.elements.zone,m);
  form.onsubmit=safe(async ev=>{
    ev.preventDefault();
    update();
    const data=new FormData(ev.target),capturedAt=captureInstant(m);
    if(!Number.isFinite(capturedAt) || capturedAt>Date.now()+60000)
      throw Error("Choose a valid time up to now. If the hour repeats, pick the first or second time.");
    await sync.enqueue("photoMetadata",e.id,{photoId:p.id,metadata:{...m,capturedAt,
      location:String(data.get("location")).trim(),...(data.has("removePin")?{pin:null}:{})}});
    detail(e.id);render();toast('Photo details saved');
  });
}));

async function photoFile(file) {
  if (file.size > 40000000)
    throw new Error("Please choose a photo smaller than 40 MB.");
  const url = URL.createObjectURL(file),
    img = new Image();
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () =>
        reject(
          new Error(
            "This photo format could not be opened. Choose a JPEG or a photo from your camera.",
          ),
        );
      img.src = url;
    });
    const scale = Math.min(
        1,
        1800 / Math.max(img.naturalWidth, img.naturalHeight),
      ),
      canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.86));
    if (!blob)
      throw new Error("Could not prepare this photo. Please try another.");
    if (blob.size > 2400000)
      blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.65));
    if (!blob || blob.size > 2500000)
      throw new Error("This photo is too large. Please choose a smaller copy.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
// The picker can return after sync, rotation or a change of surface. Bind
// its result to the original entry and never attach it to a newer form.
const pickers = new WeakMap();
export function choosePhoto(
  target,
  camera = false,
  ready = null,
  original = null,
) {
  const input = $(camera ? "camera-input" : "library-input");
  const pick = {
    target,
    ready,
    original:
      original ||
      (!ready && target !== "album" && target !== "form"
        ? facts().find((e) => e.id === target)
        : null),
    session: sync.session,
    form: $("event-form"),
    album: draft,
    includeLocation: target === "album" || autoPlaceEnabled(),
  };
  pickers.set(input, pick);
  input.value = "";
  input.oncancel = () => {
    if (pickers.get(input) !== pick) return;
    pickers.delete(input);
    input.oncancel = null;
    if (ready) track("camera_cancel");
  };
  if (ready) track("camera_direct");
  input.click();
}
function savedPhotos(id, ids) {
  const entry = sync.view().events.find((e) => e.id === id);
  if (!entry) return;
  const previous = entryHistory(facts(),entry)?.compare;
  openDialog(
    `<h2 id="dialog-title">Photo saved</h2><div class="saved-photos">${(
      entry.photos || []
    )
      .filter((p) => ids.includes(p.id))
      .map(
        (p) =>
          `<figure><img src="${esc(photoURLs.get(p.id))}" data-photo="${esc(p.id)}" alt="Saved care photo">${isCarePhoto(entry) ? `<figcaption><button class="px btn" data-keep-photo="${esc(p.id)}" data-id="${esc(id)}" aria-pressed="${p.keepsake === true}">${p.keepsake ? "Kept in Winnie" : "Keep in Winnie"}</button></figcaption>` : ""}</figure>`,
      )
      .join(
        "",
      )}</div><div class="button-row"><button class="primary" data-act="close">Done</button><button class="text-button" data-open="${esc(id)}">View care entry</button></div>${entry.type==="poop"?`<section class="saved-camera">${cameraOption()}</section>`:""}<p id="form-error" class="error" role="alert"></p>`,
  );
  if (previous) {
    for (const figure of document.querySelectorAll(".saved-photos figure")) {
      const photo = figure.querySelector("img").dataset.photo;
      const compare = document.createElement("button");
      compare.className = "secondary saved-compare";
      compare.textContent = "Compare with earlier photo";
      compare.onclick = () => compareLog(id,photo,previous,()=>savedPhotos(id,ids));
      figure.append(compare);
    }
  }
  hydratePhotos();
}
for (const id of ["camera-input", "library-input"])
  $(id).onchange = safe(async (e) => {
    const files = Array.from(e.target.files || []);
    const pick = pickers.get(e.target);
    pickers.delete(e.target);
    e.target.oncancel = null;
    e.target.value = "";
    if (!pick || pick.session !== sync.session) return;
    const { target, ready, album: albumDraft } = pick;
    if (!files.length) {
      if (ready) track("camera_cancel");
      return;
    }
    if (ready) {
      try {
        await ready;
      } catch {
        return;
      } // The log already surfaced its failed save.
    }
    if (
      pick.session !== sync.session ||
      (target === "album" && draft !== albumDraft) ||
      (target === "form" && (!pick.form || pick.form !== $("event-form")))
    )
      return;
    const sheet = $("dialog-title");
    const attached = [];
    if (files.length > 100)
      throw Error(
        "Choose up to 100 photos at a time. You can add another batch after saving.",
      );
    const fingerprints =
      target === "album"
        ? new Set(
            facts()
              .filter((e) => e.type === "moment")
              .flatMap((e) =>
                (e.photos || []).map((p) => p.metadata?.fingerprint),
              )
              .filter(Boolean),
          )
        : null;
    if (target === "album") {
      if (!albumDraft || albumDraft.busy || albumDraft.preparing) return;
      if (albumDraft.items.length + files.length > 100)
        throw Error(
          "Save this batch before adding more. Each batch holds up to 100 photos.",
        );
      albumDraft.preparing = true;
      $("form-error").textContent = "";
      renderDraft();
    }
    const controls =
      target === "form"
        ? pick.form.querySelectorAll(
            "[data-form-camera], [data-form-library], [type=submit]",
          )
        : target === state.quickPhoto?.id || target === state.detailId
          ? $("dialog-content").querySelectorAll(
              "#quick-time, #undo-quick, [data-photo-camera], [data-photo-library], [data-quality]",
            )
          : [];
    const locked = [...controls].filter((button) => !button.disabled);
    locked.forEach((button) => (button.disabled = true));
    const progress = target === state.quickPhoto?.id && $("photo-progress");
    if (progress) {
      progress.hidden = false;
      progress.textContent = "Saving photo…";
    }
    if ($("form-error")) $("form-error").textContent = "";
    if (target === "form")
      $("form-photo-status").textContent = "Preparing photos…";
    if (!progress && target !== "album" && target !== "form")
      toast("Preparing photo");
    try {
      for (const file of files) {
        if (file.size > 40000000)
          throw Error("Please choose a photo smaller than 40 MB.");
        const metadata = await readPhotoMetadata(file, {
          includeLocation:
            pick.includeLocation && (target === "album" || autoPlaceEnabled()),
        });
        if (id === "camera-input" && !metadata.wall) {
          metadata.capturedAt = Date.now();
          metadata.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
          metadata.wall = wallTime(metadata.capturedAt, metadata.timezone);
          metadata.origin = "camera";
        }
        if (metadata.pin) {
          await loadCities().catch(() => {});
          const city = cityFor({ placePin: metadata.pin });
          if (city) metadata.location = cityLabel(city);
        }
        const blob = await photoFile(file);
        if (pick.session !== sync.session) return;
        if (target === "album") {
          if (!albumDraft || draft !== albumDraft || albumDraft.busy) return;
          if (
            albumDraft.items.some(
              (item) => item.metadata.fingerprint === metadata.fingerprint,
            ) ||
            fingerprints.has(metadata.fingerprint)
          ) {
            toast("This photo is already in Winnie.");
            continue;
          }
          albumDraft.items.push({
            id: uid(),
            photoId: uid(),
            blob,
            metadata,
            url: URL.createObjectURL(blob),
          });
          markDialogDirty();
          await persistDialogDraft();
          renderDraft();
        } else if (target === "form") {
          if (pick.form !== $("event-form")) return;
          state.formPhotos.push({ blob, metadata, photoId: uid() });
          markDialogDirty();
        } else {
          const guard=pick.original?e=>samePhotoTarget(pick.original,e,attached):null;
          const photoId = await sync.addPhoto(target, blob, metadata,undefined,guard);
          cachePhoto(photoId, blob);
          attached.push(photoId);
        }
      }
      if (target === "album") toast("Photos ready to save");
      else if (target !== "form") {
        if (pick.session !== sync.session) return;
        const sameSheet =
          $("dialog").open && sheet && $("dialog-title") === sheet;
        if (ready) {
          track("camera_saved");
          if (sameSheet && state.quickPhoto?.id === target) closeDialog();
          const entry = facts().find(e => e.id === target);
          const previous = entryHistory(facts(), entry)?.compare;
          toast("Poop and photo saved", null, [
            ["Review", () => detail(target)],
            ...(previous && attached.length ? [
              ["Compare", () => compareLog(target, attached[0], previous, closeDialog)]
            ] : []),
          ]);
        } else {
          toast(
            `${files.length === 1 ? "Photo" : "Photos"} saved on this device.`,
          );
          if (sameSheet && state.quickPhoto?.id === target) {
            savedPhotos(target, attached);
          } else if (sameSheet && state.detailId === target) detail(target);
        }
        render();
      } else toast("Photo attached. Save to keep it.");
    } catch (error) {
      if (pick.session !== sync.session) return;
      if (error?.name === "NotReadableError")
        throw Error(
          "This photo couldn’t be read. Choose a copy saved on this phone or try another.",
        );
      throw error;
    } finally {
      if (progress) progress.hidden = true;
      locked.forEach((button) => (button.disabled = false));
      if (target === state.detailId || target === state.quickPhoto?.id)
        refreshOpenEntry();
      if (target === "form" && pick.form === $("event-form")) {
        const count = state.formPhotos.length;
        $("form-photo-status").textContent = count
          ? count + (count === 1 ? " photo" : " photos") + " ready to keep."
          : "";
      }
      if (target === "album" && albumDraft === draft) {
        albumDraft.preparing = false;
        renderDraft();
      }
    }
  });
export function download(value, name, type = "application/json") {
  const blob =
      value instanceof Blob
        ? value
        : new Blob([JSON.stringify(value, null, 2)], { type }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
