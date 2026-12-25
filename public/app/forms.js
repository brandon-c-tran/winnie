// Entry, shared plan, and place forms.
import { bindTimeField } from "./time-field.js?v=4.40";
import { clocks, validZone, wallTime } from "../time-zone.js?v=4.40";
import { watchMedLog } from "./med-log.js?v=4.40";
import { track } from "./activity.js?v=4.40";
import { walkOverlaps } from "../nearby.js?v=4.40";
import { eventPosition, placeName, placeLabel } from "../places.js?v=4.40";
import {
  validPin,
  mapURL,
  canCaptureHere,
  capturePlace,
} from "../care-state.js?v=4.40";
import { GROOMING } from "../icons.js?v=4.40";
import { normalizeFood } from "../everyday.js?v=4.40";
import { autoPlace, facts, fridge, sync, undoCreated } from "./services.js?v=4.40";
import {
  $,
  TYPES,
  clock,
  dateLabel,
  dateTime,
  esc,
  uid,
} from "./format.js?v=4.40";
import {
  closeDialog,
  openDialog,
  safe,
  toast,
  retainDialogDraft,
  resumeDialogDraft,
  draftFields,
  applyDraftFields,
  persistDialogDraft,
} from "./ui.js?v=4.40";
import { render } from "./today.js?v=4.40";
import { detail, eventLabel } from "./entries.js?v=4.40";
import { state } from "./state.js?v=4.40";

export function editForm(
  type = "note",
  id = null,
  defaults = {},
  restored = null,
) {
  const draftKey = `entry:${sync.session?.home || ""}:${id || type}`;
  if (!restored && resumeDialogDraft(draftKey)) return;
  if (id) autoPlace.cancel(id);
  const e =
    restored?.original ||
    (id
      ? sync.view().events.find((e) => e.id === id)
      : {
          type,
          time: Date.now(),
          end_time: null,
          note: "",
          who: "us",
          tags: [],
          ...defaults,
        });
  if (!e) return;
  const zone = validZone(restored?.zone) ? restored.zone : clocks.zone;
  const editorTime = (time) => wallTime(time, zone);
  const eventId = restored?.eventId || id || uid();
  let savedRevision = restored?.savedRevision ?? (id ? e.revision : undefined);
  let entrySaved = restored?.entrySaved || false;
  state.formPhotos = restored?.photos || [];
  state.formType = e.type;
  openDialog(
    `<h2 id="dialog-title">${id ? "Edit entry" : e.type === "moment" ? "Add photo" : "New entry"}</h2><form id="event-form"><label>What happened?<select name="type">${Object.entries(
      TYPES,
    )
      .map(
        ([t, [, l]]) =>
          `<option value="${t}" ${e.type === t ? "selected" : ""}>${l}</option>`,
      )
      .join(
        "",
      )}</select></label><label id="title-label" ${e.type === "grooming" ? "" : "hidden"}>What was done<input name="careTitle" maxlength="60" value="${esc(e.careTitle || "")}" placeholder="Bath" list="groom-titles"><datalist id="groom-titles">${GROOMING.map(([t]) => `<option value="${t}"></option>`).join("")}</datalist></label><label id="foods-label" ${e.type === "meal" ? "" : "hidden"}>What he ate<input name="foods" maxlength="500" value="${esc((e.foods || []).join(", "))}" placeholder="Chicken, sardine…"></label><label>When<input name="time" type="datetime-local" value="${editorTime(e.time)}" required></label><label id="end-label" ${["nap", "slumber", "walk", "outing", "episode", "appointment", "travel", "covered_gap"].includes(e.type) ? "" : "hidden"}>Ended<input name="end_time" type="datetime-local" value="${e.end_time ? editorTime(e.end_time) : ""}"></label><label>${e.type === "moment" ? "Caption" : "Note"} <span class="fine">(optional)</span><textarea name="note" maxlength="10000" placeholder="Optional">${esc(e.note || "")}</textarea></label><details><summary class="fine">More details</summary><label>Who provided care?<select name="who">${["us", "trainer", "sitter", "unknown"].map((w) => `<option value="${w}" ${e.who === w ? "selected" : ""}>${w === "us" ? "Us" : w}</option>`).join("")}</select></label><label>Tags<input name="tags" value="${esc((e.tags || []).join(", "))}" placeholder="outdoors, self-signaled"></label><label>Place<input name="location" maxlength="500" value="${esc(placeName(e))}"></label><label>Time accuracy<select name="time_precision">${["exact", "approx", "unknown", ...(["day", "date", "interval"].includes(e.time_precision) ? [e.time_precision] : [])].map((t) => `<option ${e.time_precision === t ? "selected" : ""}>${t}</option>`).join("")}</select></label></details>${!id ? '<div class="button-row"><button type="button" class="secondary small" data-form-camera>Take photo</button><button type="button" class="secondary small" data-form-library>Choose photos</button></div><p id="form-photo-status" class="fine"></p>' : ""}<p id="form-error" class="error" role="alert"></p><div class="button-row"><button type="submit" class="primary">${id ? "Save changes" : "Save entry"}</button><button type="button" class="secondary" data-act="close">Cancel</button></div></form>`,
  );
  const f = $("event-form");
  const reviewMedication = !id && !entrySaved ? watchMedLog(f) : null;
  const originalFields = draftFields(f);
  track("entry_form");
  if (e.suggestedFrom) {
    $("dialog-title").textContent = "Review walk";
    f.insertAdjacentHTML("afterbegin", '<p class="fine">Times are estimates from two potty logs. Edit them to match the walk.</p>');
  }
  retainDialogDraft(draftKey, reviewMedication?.resume, undefined, () => ({
    kind: "entry",
    zone,
    type,
    id,
    original: e,
    eventId,
    savedRevision,
    entrySaved,
    fields: draftFields(f),
    photos: state.formPhotos.slice(),
  }));
  const startClock = bindTimeField(f.elements.time, zone, { initial: e.time });
  const endClock = bindTimeField(f.elements.end_time, zone, { initial: e.end_time });
  f.elements.type.addEventListener("change", () => {
    $("foods-label").hidden = f.elements.type.value !== "meal";
  });
  f.elements.type.addEventListener("change", () => {
    $("title-label").hidden = f.elements.type.value !== "grooming";
  });
  f.elements.type.onchange = () => {
    $("end-label").hidden = ![
      "nap",
      "slumber",
      "walk",
      "outing",
      "episode",
      "appointment",
      "travel",
      "covered_gap",
    ].includes(f.elements.type.value);
    endClock.refresh(e.end_time);
  };
  if (restored) {
    applyDraftFields(f, restored.fields);
    startClock.refresh(e.time);
    f.elements.type.dispatchEvent(new Event("change"));
    if ($("form-photo-status"))
      $("form-photo-status").textContent = state.formPhotos.length
        ? `${state.formPhotos.length} photos ready to keep.`
        : "";
  }
  f.onsubmit = safe(async (ev) => {
    ev.preventDefault();
    const submit = f.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      // Native minute fields discard seconds and the original offset. A
      // note-only edit must not move a record (especially in a repeated hour).
      const input = new FormData(f);
      const sameStart = id && startClock.read() === Math.floor(e.time / 60000) * 60000;
      const sameEnd =
        id && e.end_time && endClock.read() === Math.floor(e.end_time / 60000) * 60000;
      const payload = {
        type: input.get("type"),
        ...(input.get("type") === "meal"
          ? {
              foods: String(input.get("foods") || "")
                .split(",")
                .map(normalizeFood)
                .filter(Boolean),
            }
          : {}),
        time: sameStart ? e.time : startClock.read(),
        end_time:
          input.get("end_time") && !$("end-label").hidden
            ? sameEnd
              ? e.end_time
              : endClock.read()
            : null,
        note: input.get("note").trim(),
        who: input.get("who"),
        tags: input
          .get("tags")
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        location:
          input.get("location") === placeName(e)
            ? e.location || ""
            : input.get("location"),
        ...(input.get("location") !== placeName(e) ? { placePin: null } : {}),
        time_precision: input.get("time_precision"),
        ...(input.get("type") === "grooming"
          ? { careTitle: String(input.get("careTitle") || "").trim() }
          : {}),
        ...(sameStart
          ? {}
          : {
              timezone: zone,
              retroactive: true,
            }),
      };
      if (!Number.isFinite(payload.time) || (payload.end_time != null && !Number.isFinite(payload.end_time)))
        throw Error("Choose a valid date and time.");
      if (e.suggestedFrom && !entrySaved && payload.type === "walk") {
        if (!payload.end_time || payload.end_time <= payload.time || payload.end_time > Date.now())
          throw new Error("Choose a completed walk with a start and end time.");
        if (facts().some((row) => walkOverlaps(row, payload.time, payload.end_time)))
          throw new Error("A walk is already logged at this time.");
      }
      if (payload.end_time != null && payload.end_time < payload.time)
        throw new Error("The end time must be after the start.");
      if (
        payload.type === "moment" &&
        !payload.note &&
        !state.formPhotos.length &&
        !e.photos?.length
      )
        throw new Error("Choose a photo or add a few words for this moment.");
      if (!entrySaved && reviewMedication && payload.type === "medication") {
        const checked = reviewMedication.review(payload.time);
        if (!checked) return;
        payload.checkedNearby = checked;
      }
      // Send only the fields actually edited. Choosing to keep an offline
      // note must not put back an older meal, time or place from the form.
      if (id && !entrySaved) {
        for (const field of Object.keys(payload)) {
          if (!Object.hasOwn(originalFields, field)) continue;
          if (field === "end_time" && payload.end_time === null && e.end_time &&
              input.get("type") !== e.type) continue;
          if (field === "time" && !sameStart) continue;
          if (field === "end_time" && payload.end_time && !sameEnd) continue;
          if (originalFields[field] === input.get(field)) delete payload[field];
        }
        if (!Object.keys(payload).length) {
          closeDialog();
          return;
        }
      }
      await sync.enqueue(
        id || entrySaved ? "edit" : "create",
        eventId,
        payload,
        savedRevision,
      );
      if(!entrySaved){
        track("entry_saved");
        if (e.suggestedFrom && payload.type === "walk") track("walk_saved");
      }
      if (
        !id &&
        !entrySaved &&
        !e.suggestedFrom &&
        !e.retroactive &&
        payload.time === Math.floor(e.time / 60000) * 60000 &&
        payload.time_precision === "exact"
      )
        void autoPlace.attach(eventId);
      entrySaved = true;
      savedRevision = sync
        .view()
        .events.find((e) => e.id === eventId)?.revision;
      persistDialogDraft();
      while (state.formPhotos.length) {
        const photo = state.formPhotos[0];
        await sync.addPhoto(
          eventId,
          photo.blob || photo,
          photo.metadata || null,
          photo.photoId,
        );
        state.formPhotos.shift();
        savedRevision = sync
          .view()
          .events.find((e) => e.id === eventId)?.revision;
        persistDialogDraft();
      }
      closeDialog();
      toast("Saved", id ? null : undoCreated(eventId));
      if (
        ["pee", "poop"].includes(payload.type) &&
        !id &&
        !state.formPhotos.length
      )
        render();
    } finally {
      submit.disabled = false;
    }
  });
}
document.addEventListener("winnie:resume-draft", ({ detail: data }) => {
  if (data?.kind === "entry") editForm(data.type, data.id, {}, data);
});
export function plan() {
  fridge.edit();
}
export function nextCareForm() {
  const p = sync.view().profile,
    n = p.nextCare;
  openDialog(
    `<h2 id="dialog-title">Shared plan</h2><form id="next-care-form"><label>Next step<input name="label" maxlength="200" required placeholder="e.g. Evening walk" value="${esc(n?.label || "")}"></label><label>When <span class="fine">(optional)</span><input name="due" type="datetime-local" value="${n?.dueAt ? dateTime(n.dueAt) : ""}"></label><label>Who’s doing it?<select name="person"><option value="">Not decided</option><option value="brandon" ${n?.claimedBy === "brandon" ? "selected" : ""}>Brandon</option><option value="kim" ${n?.claimedBy === "kim" ? "selected" : ""}>Kim</option></select></label><div class="button-row"><button class="primary">Save plan</button><button type="button" class="secondary" data-act="close">Cancel</button>${n ? '<button type="button" class="text-button" id="clear-care-plan">Clear plan</button>' : ""}</div><p id="form-error" class="error" role="alert"></p></form>`,
  );
  const due = bindTimeField($("next-care-form").elements.due, clocks.zone, { initial: n?.dueAt });
  $("next-care-form").onsubmit = safe(async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const nextCare = {
      label: f.get("label").trim(),
      dueAt: f.get("due") ? due.read() : null,
      claimedBy: f.get("person"),
    };
    if (
      !nextCare.label ||
      (nextCare.dueAt !== null && !Number.isFinite(nextCare.dueAt))
    )
      throw Error("Choose a next step and a valid time.");
    await sync.enqueue("profile", null, { nextCare }, p.revision);
    closeDialog();
    toast("Plan saved");
  });
  if (n)
    $("clear-care-plan").onclick = safe(async () => {
      await fridge.putPlanAway(p);
      closeDialog();
      toast("Plan kept in Saved.");
    });
}
export function placeSummary(e) {
  const url = mapURL(e);
  return url
    ? `<div class="place-summary"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">⌖ ${esc(placeLabel(e))} ↗</a>${validPin(e.placePin) ? `<p class="fine">Estimated accuracy of ${Math.round(e.placePin.accuracy)} m</p>` : ""}</div>`
    : "";
}
function pinDetails(entry, pin) {
  const accuracy = Number.isFinite(pin.accuracy)
    ? `<br>Accurate to about ${Math.round(pin.accuracy)} m`
    : "";
  return esc(placeLabel(entry)) + accuracy;
}
export function placePicker(id) {
  autoPlace.cancel(id);
  const e = sync.view().events.find((e) => e.id === id && !e.deletedAt);
  if (!e) return;
  let pin = validPin(e.placePin) ? e.placePin : eventPosition(e),
    pinChanged = false,
    locating = false;
  const recent = [...new Set(facts().map(placeName).filter(Boolean))].slice(
    0,
    12,
  );
  openDialog(
    `<h2 id="dialog-title">Place</h2><p class="fine"><b>${esc(eventLabel(e))}</b><br>${dateLabel(e.time)} at ${clock(e.time)}</p><form id="place-form"><label>Place name<input name="place" maxlength="500" list="recent-places" placeholder="Home, the park, the beach" value="${esc(placeName(e))}"></label><datalist id="recent-places">${recent.map((p) => `<option value="${esc(p)}"></option>`).join("")}</datalist>${canCaptureHere(e) ? '<button type="button" class="secondary small" id="capture-place">Use current location</button>' : ""}<p id="pin-status" class="fine" role="status">${pin ? pinDetails(e, pin) : "No map pin attached."}</p><button type="button" class="text-button" id="remove-pin" ${pin ? "" : "hidden"}>Remove map pin</button><div class="button-row"><button class="primary" id="save-place">Save place</button><button type="button" class="secondary" data-act="close">Cancel</button></div><p id="form-error" class="error" role="alert"></p></form>`,
  );
  const form = $("place-form"),
    status = $("pin-status"),
    save = $("save-place"),
    remove = $("remove-pin"),
    capture = $("capture-place");
  if (capture)
    capture.onclick = async () => {
      if (locating) return;
      locating = true;
      capture.disabled = true;
      save.disabled = true;
      status.textContent = "Finding this spot…";
      try {
        const found = await capturePlace();
        if (!form.isConnected) return;
        if (!canCaptureHere(e))
          throw Error(
            "This entry is now too old for a current location. Name the place instead.",
          );
        pin = found;
        pinChanged = true;
        status.innerHTML = pinDetails({ placePin: pin }, pin);
        remove.hidden = false;
      } catch (err) {
        if (form.isConnected) status.textContent = err.message;
      } finally {
        locating = false;
        capture.disabled = false;
        save.disabled = false;
      }
    };
  remove.onclick = () => {
    pin = null;
    pinChanged = true;
    remove.hidden = true;
    status.textContent = "Map pin removed. Save to keep this change.";
  };
  form.onsubmit = safe(async (ev) => {
    ev.preventDefault();
    if (locating) return;
    save.disabled = true;
    try {
      await sync.enqueue(
        "edit",
        id,
        {
          location:
            new FormData(form).get("place").trim() === placeName(e) &&
            !pinChanged
              ? e.location || ""
              : new FormData(form).get("place").trim(),
          ...(pinChanged ? { placePin: pin } : {}),
        },
        e.revision,
      );
      detail(id);
      toast("Place saved");
    } finally {
      save.disabled = false;
    }
  });
}
