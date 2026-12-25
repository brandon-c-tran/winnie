import { collectSnapshot, mergeSnapshot, SnapshotMismatch, syncQuery } from "./snapshot.js?v=4.40";
import { notificationState } from "./everyday.js?v=4.40";
const SESSION = "winnie:v4:session";
const API = "/.netlify/functions/api";
const empty = () => ({
  snapshot: {
    events: [],
    revision: 0,
    profile: { revision: 1, routine: "", goal: "" },
  },
  queue: [],
  legacy: null,
  reviewed: [],
});
// Older builds could leave another caregiver's unsent changes under the
// same home key. Preserve those rows on disk, but don't display, export,
// review or upload them as the person currently using the phone.
function forProfile(data, person) {
  if (!data || !person) return data;
  const other = data.queue.find((q) => q.person && q.person !== person);
  return other
    ? {
        ...data,
        heldBy: other.person,
        queue: data.queue.filter((q) => !q.person || q.person === person),
      }
    : data;
}
function checkTarget(data, eventId, person) {
  for (const q of data.queue) {
    if (q.command.eventId !== eventId) continue;
    if (q.person && q.person !== person)
      throw Error(
        "Switch to the person who saved the pending change to this entry first.",
      );
    if (q.error) throw Error("Review the pending change for this entry first.");
  }
}

// Only a quick Undo may retract a new offline log. A normal deletion
// needs a tombstone so the separate Restore action still works. Never
// discard an attachment, another person's work or an uncertain delivery.
function retractOffline(data, current, person) {
  if (
    !current.pending ||
    current.loggedBy !== person ||
    data.snapshot.events.some((e) => e.id === current.id)
  )
    return false;
  const rows = data.queue.filter((q) => q.command.eventId === current.id);
  const [first, ...later] = rows;
  if (
    !first?.neverSent ||
    first.command.kind !== "create" ||
    rows.some((q) => q.person !== person || q.error || q.upload)
  )
    return false;
  const allowed = [
    "placePin",
    "tags",
    "time",
    "time_precision",
    "retroactive",
    "timezone",
  ];
  if (
    later.some(
      ({ command: c }) =>
        c.kind !== "edit" ||
        Object.keys(c.payload).some((key) => !allowed.includes(key)),
    )
  )
    return false;
  data.queue = data.queue.filter((q) => q.command.eventId !== current.id);
  return true;
}
// Never send a later edit for a log with a conflict waiting for review.
function nextChange(queue, person) {
  const blocked = new Set();
  for (const q of queue) {
    if (q.error || (q.person && q.person !== person))
      blocked.add(q.command.eventId);
    else if (!blocked.has(q.command.eventId)) return q;
  }
}
// A new care log can conflict with an entirely different entry. Only the
// exact version reviewed can be acknowledged as a separate log on retry.
export function separateCare(item) {
  const { kind, eventId, payload } = item.command;
  return (
    kind === "create" &&
    !!item.current?.id &&
    item.current.id !== eventId &&
    !!(payload?.repeatOf || Array.isArray(payload?.checkedNearby))
  );
}

// Automatic location is a second write, often queued before a phone is
// online. A pin shown with a new log can follow only that same new log.
export function includesNewPin(parent, next) {
  const c = next?.command;
  return (
    separateCare(parent) &&
    !next?.error &&
    next?.person === parent.person &&
    c?.eventId === parent.command.eventId &&
    c.kind === "edit" &&
    c.expectedRevision === 1 &&
    !!c.payload?.placePin &&
    Object.keys(c.payload).length === 1
  );
}
// A conflict response may have arrived after the last poll. Conversely,
// polling while a review is open can bring a newer shared copy.
export function reviewEntry(data, item) {
  const { eventId, kind } = item.command;
  if (separateCare(item)) {
    const latest = data.snapshot.events.find(e => e.id === item.current.id);
    return latest?.revision >= item.current.revision ? latest : item.current;
  }
  const shared = kind === "profile"
    ? data.snapshot.profile
    : data.snapshot.events.find(e => e.id === eventId);
  return (shared?.revision || 0) >= (item.current?.revision || 0)
    ? shared
    : item.current;
}
const uid = () => crypto.randomUUID();
const ordered = (v) =>
  Array.isArray(v)
    ? v.map(ordered)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, ordered(v[k])]),
        )
      : v;
export function legacyMatches(old, shared) {
  return (
    !!shared &&
    !shared.deletedAt &&
    Object.keys(old).every(
      (k) =>
        JSON.stringify(ordered(old[k])) === JSON.stringify(ordered(shared[k])),
    )
  );
}
// The shared snapshot with this device's pending changes applied. Copy-on-write: only
// events touched by a pending change are cloned, so the input is never mutated.
export function project(data) {
  const base = data.snapshot;
  const snap = {
    ...base,
    events: base.events.slice(),
    profile: structuredClone(base.profile),
  };
  if (!data.queue.length) return snap;
  const index = new Map(snap.events.map((e, i) => [e.id, i]));
  const owned = new Set();
  const writable = (id) => {
    const i = index.get(id);
    if (i === undefined) return undefined;
    if (!owned.has(i)) {
      snap.events[i] = structuredClone(snap.events[i]);
      owned.add(i);
    }
    return snap.events[i];
  };
  const blocked = new Set();
  for (const item of data.queue) {
    const c = item.command;
    if (item.error) blocked.add(c.eventId);
    if (blocked.has(c.eventId)) continue;
    const e = ["create", "recover", "profile"].includes(c.kind)
      ? index.has(c.eventId)
      : writable(c.eventId);
    if (c.kind === "profile") {
      Object.assign(snap.profile, c.payload);
      snap.profile.revision++;
      continue;
    }
    if (["create", "recover"].includes(c.kind)) {
      if (!e) {
        index.set(c.eventId, snap.events.length);
        owned.add(snap.events.length);
        snap.events.push({
          ...c.payload,
          id: c.eventId,
          revision: 1,
          loggedBy: c.kind === "recover" ? undefined : item.person,
          photos: [],
          pending: true,
        });
      }
    } else if (e) {
      if (c.kind === "recollect") {
        e.recollections ||= {};
        if (c.payload.text.trim()) e.recollections[item.person] = {text:c.payload.text.trim()};
        else delete e.recollections[item.person];
      }
      if (c.kind === "react") {
        e.reactions ||= {};
        if (c.payload.emoji)
          e.reactions[item.person] = { emoji: c.payload.emoji };
        else delete e.reactions[item.person];
      }
      if (c.kind === "edit") Object.assign(e, c.payload);
      if (c.kind === "delete") e.deletedAt = Date.now();
      if (c.kind === "restore") delete e.deletedAt;
      // A lost receipt can leave the same attachment in both the
      // snapshot and the queue until the idempotent retry succeeds.
      if (c.kind === "attach" && e.photos?.some(p => p.id === c.payload.photoId)) {
        e.pending = true;
        continue;
      }
      if (c.kind === "attach")
        e.photos = [
          ...(e.photos || []),
          { id: c.payload.photoId, addedBy: item.person, ...(c.payload.metadata ? {metadata: c.payload.metadata} : {}) },
        ];
      if (c.kind === "photoMetadata")
        e.photos = (e.photos || []).map(p => p.id === c.payload.photoId ? {...p, metadata:c.payload.metadata} : p);
      if (c.kind === "keepPhoto")
        e.photos = (e.photos || []).map(p => p.id === c.payload.photoId ? {...p, keepsake: c.payload.keep} : p);
      if (c.kind === "removePhoto")
        e.photos = (e.photos || []).filter((p) => p.id !== c.payload.photoId);
      e.revision++;
      e.pending = true;
    }
  }
  return snap;
}
export class WinnieSync extends EventTarget {
  data = empty();
  session = null;
  busy = false;
  localWrites = 0;
  lastError = "";
  lastChecked = 0;
  async init() {
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("winnie-v4", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("homes");
        req.result.createObjectStore("photos");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      this.sessionValue = localStorage.getItem(SESSION);
      this.session = JSON.parse(this.sessionValue);
    } catch {}
    window.addEventListener("storage", (ev) => {
      if (ev.key === SESSION || ev.key === null) this.currentTab();
    });
    window.addEventListener("pageshow", () => this.currentTab());
    if (this.session) this.data = (await this.read()) || empty();
    if (!this.currentTab()) return;
    window.addEventListener("offline", () => {
      this.needsCheck = true;
      this.emit();
    });
    window.addEventListener("online", () => this.flush());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) this.flush();
    });
    setInterval(() => {
      if (!document.hidden) this.flush();
    }, 15000);
    this.channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("winnie-v4")
        : null;
    if (this.channel)
      this.channel.onmessage = async () => {
        const session = this.session;
        if (session && this.currentTab()) {
          const data = await this.read();
          if (this.session !== session) return;
          this.data = data || empty();
          this.emit();
        }
      };
    this.emit();
    if (this.session) this.flush();
  }
  // An installed app and another tab may share storage. A suspended tab can
  // miss the storage event, so also check synchronously before reads and saves.
  currentTab() {
    if (this.retired) return false;
    if (this.sessionValue === undefined) return true;
    try {
      if (localStorage.getItem(SESSION) === this.sessionValue) return true;
    } catch {
      // If a previously readable profile disappeared, stop using its credentials.
    }
    this.retired = true;
    this.channel?.close();
    this.dispatchEvent(new Event("profile-changed"));
    return false;
  }
  activate(session) {
    if (!this.currentTab()) throw Error("The active profile changed. Reopen Winnie.");
    const value = JSON.stringify(session);
    localStorage.setItem(SESSION, value);
    this.sessionValue = value;
    this.session = session;
  }
  async disconnect() {
    const from = this.session;
    this.requireSession(from);
    const stored = (await this.read()) || empty();
    this.requireSession(from);
    if (stored.queue.some(q => !q.person || q.person === from.person)) {
      this.data = stored;
      this.emit();
      throw Error("Finish syncing or reviewing this phone's changes before switching person.");
    }
    localStorage.removeItem(SESSION);
    this.sessionValue = null;
    this.session = null;
  }
  emit() {
    if (this.retired) return;
    // A save, a partner update or a session change needs the full care view.
    // Progress and successful polls alone only affect the sync indicator.
    const changed = this.lastView !== this.data || this.lastSession !== this.session;
    this.lastView = this.data;
    this.lastSession = this.session;
    this.dispatchEvent(new Event(changed ? "change" : "status"));
  }
  read() {
    const { home, person } = this.session;
    return new Promise((resolve, reject) => {
      const r = this.db
        .transaction("homes")
        .objectStore("homes")
        .get(home);
      r.onsuccess = () => resolve(forProfile(r.result, person));
      r.onerror = () => reject(r.error);
    });
  }
  // An IndexedDB callback can finish after Reconnect. Never copy a value
  // read with one home key into another, or publish it to the new profile.
  requireSession(session) {
    if (!session || session !== this.session || !this.currentTab())
      throw new Error("The active profile changed. Reopen this entry to continue.");
  }
  async writeHome(home,check,fn,stores=["homes"]) {
    check();
    return await new Promise((resolve, reject) => {
      const tx = this.db.transaction(stores, "readwrite"),
        store = tx.objectStore("homes"),
        req = store.get(home);
      let value;
      req.onsuccess = () => {
        value = req.result || empty();
        try {
          check();
          fn(value, tx);
          store.put(value, home);
        } catch (err) {
          reject(err);
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onerror = () =>
        reject(tx.error || new Error("Could not save on this device."));
      tx.onabort = () =>
        reject(tx.error || new Error("Could not save on this device."));
    });
  }
  async change(fn, stores = ["homes"]) {
    const session = this.session;
    this.requireSession(session);
    const result = await this.writeHome(session.home,()=>this.requireSession(session),fn,stores);
    this.requireSession(session);
    this.data = forProfile(result, session.person);
    this.channel?.postMessage({ changed: true });
    this.emit();
    return this.data;
  }
  // Do not activate a device until its complete, validated log is on disk.
  // A failed storage transaction leaves the pending identity ready to retry.
  async finishConnection(previous,data,pending,code) {
    const {home,token,person}=data;
    if (!/^[a-f0-9]{64}$/.test(home) || person!==pending.person ||
        token!==pending.deviceId+"."+pending.secret || data.delta || data.unchanged)
      throw new SnapshotMismatch();
    const publicData=mergeSnapshot({revision:0},data);
    const check=()=>{
      if(this.session!==previous || !this.currentTab())
        throw Error("The active profile changed. Reopen Winnie.");
    };
    const saved=await this.writeHome(home,check,d=>{
      d.snapshot=mergeSnapshot(d.snapshot,publicData);
      if (code && !d.legacy && localStorage.getItem("winnie:bin") === code) {
        const raw = localStorage.getItem("winnie:local");
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            d.legacy = {
              events: Array.isArray(parsed) ? parsed : parsed.events || [],
              capturedAt: Date.now(),
              archived: false,
            };
            const byId = new Map(publicData.events.map((e) => [e.id, e]));
            d.reviewed.push(
              ...d.legacy.events
                .filter((e) => legacyMatches(e, byId.get(e.id)))
                .map((e) => e.id),
            );
          } catch {
            d.legacyRaw = raw;
          }
        }
      }
    });
    check();
    this.activate({home,token,person,...(code?{code}:{})});
    localStorage.removeItem(code ? "winnie:v4:pair" : "winnie:v4:join");
    this.data=forProfile(saved,person);
    this.channel?.postMessage({changed:true});
    this.emit();
    navigator.storage?.persist?.().catch(()=>{});
    this.flush();
  }
  async request(action,options) {
    const session=this.session;
    const data=await this.requestPart(action,options,session);
    if (!data?.page) return data;
    // A new device can authenticate follow-up pages before its session is
    // activated. Never persist a token or remove a pending join on failure.
    const identity=action==="pair" || action==="join" ? data : session;
    const check=()=>{
      if(this.session!==session || !this.currentTab())
        throw Error("The active profile changed. Reopen Winnie.");
    };
    const complete=await collectSnapshot(data, async (version,offset)=>{
      check();
      return this.requestPart("snapshot-page",{
        extra:`&version=${version}&offset=${offset}`,signal:options?.signal,
      },identity);
    });
    check();
    return complete;
  }
  async requestPart(action, { method = "GET", value, raw, extra = "", verify=false, signal } = {},identity) {
    if (!this.currentTab()) throw Error("The active profile changed. Reopen Winnie.");
    const headers = identity
      ? {
          Authorization: `Bearer ${identity.token}`,
          "X-Winnie-Home": identity.home,
        }
      : {};
    headers["X-Winnie-Sync"]="pages-v1";
    if (value !== undefined) headers["Content-Type"] = "application/json";
    const timeout=AbortSignal.timeout(45000);
    const res = await fetch(`${API}?action=${action}${extra}`, {
      method,
      headers,
      body: raw || (value !== undefined ? JSON.stringify(value) : undefined),
      cache: "no-store",
      signal: signal && AbortSignal.any ? AbortSignal.any([timeout,signal]) : timeout,
    });
    if (action === "photo" && method === "GET" && res.ok) {
      if(!verify) return res.blob();
      const bytes=new Uint8Array(await res.arrayBuffer());
      return {bytes,sha256:res.headers.get("X-Winnie-SHA256"),type:res.headers.get("Content-Type")};
    }
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(
        "The server did not confirm this action. It remains pending.",
      );
    }
    if (!res.ok) {
      const err = new Error(data.error || "Please try again.");
      err.status = res.status;
      err.current = data.current;
      throw err;
    }
    return data;
  }
  async pair(code, person, name) {
    let pending;
    try {
      pending = JSON.parse(localStorage.getItem("winnie:v4:pair"));
    } catch {}
    if (!pending || pending.code !== code || pending.person !== person) {
      pending = {
        code,
        person,
        name,
        deviceId: uid(),
        secret: Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join(""),
      };
      localStorage.setItem("winnie:v4:pair", JSON.stringify(pending));
    }
    const previous=this.session;
    const data = await this.request("pair", { method:"POST",value:pending });
    await this.finishConnection(previous,data,pending,code);
  }
  // A short-lived code another phone can enter with join(). Returns { code: "XXXX-XXXX", expires }.
  async createJoinCode() {
    const { code, expires } = await this.request("invite", {
      method: "POST",
      value: {},
    });
    return { code, expires };
  }
  async join(code, person, name) {
    // The code itself is never stored; only this device's identity is kept so a
    // retry after a lost response reuses it and the server accepts it again.
    let pending;
    try {
      pending = JSON.parse(localStorage.getItem("winnie:v4:join"));
    } catch {}
    if (!pending || pending.person !== person) {
      pending = {
        person,
        name,
        deviceId: uid(),
        secret: Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join(""),
      };
      localStorage.setItem("winnie:v4:join", JSON.stringify(pending));
    }
    const previous=this.session;
    const data=await this.request("join",{method:"POST",value:{...pending,name:name??pending.name,code}});
    await this.finishConnection(previous,data,pending);
  }
  // Cached until the data changes; every write replaces this.data with a new object.
  view() {
    if (this.viewOf !== this.data) {
      this.viewOf = this.data;
      this.viewCache = project(this.data);
    }
    return this.viewCache;
  }
  // A user action can still be waiting for IndexedDB before it appears
  // in the send queue. Keep overlapping saves visible until the last one ends.
  async saving(action) {
    if (++this.localWrites === 1) this.dispatchEvent(new Event("status"));
    try {
      return await action();
    } finally {
      if (--this.localWrites === 0) this.dispatchEvent(new Event("status"));
    }
  }
  // Count a save only after the local transaction succeeds. No payload,
  // identifier or server response is passed to the activity store.
  async enqueue(kind, eventId, payload = {}, baseRevision, options) {
    const start = Date.now();
    let result;
    try {
      result = await this.saving(() =>
        this.queueCommand(kind, eventId, payload, baseRevision, options),
      );
    } catch (error) {
      this.measure?.("local_failed");
      throw error;
    }
    if (this.measure) {
      const elapsed = Date.now() - start;
      const metrics = [
        elapsed < 250
          ? "local_fast"
          : elapsed < 1000
            ? "local_ok"
            : "local_slow",
      ];
      if (navigator.onLine === false) metrics.push("offline_save");
      if (kind === "create" && !payload.historical) {
        const type = payload.type;
        if (type === "moment") metrics.push("moment");
        else
          metrics.push(
            "created",
            ["pee", "poop", "meal", "walk"].includes(type)
              ? type
              : ["nap", "slumber"].includes(type)
                ? "sleep"
                : "other",
          );
      } else if (kind === "edit" && !Object.hasOwn(payload, "placePin"))
        metrics.push("edit");
      else if (kind === "delete") metrics.push("deleted");
      else if (kind === "restore") metrics.push("restored");
      this.measure(...metrics);
    }
    return result;
  }
  async queueCommand(kind, eventId, payload, baseRevision, options) {
    let id;
    await this.change((d) => {
      checkTarget(d, eventId, this.session.person);
      const command = {
        protocol: 4,
        operationId: uid(),
        kind,
        eventId,
        payload,
      };
      if (!["create", "recover"].includes(kind)) {
        const snap = project(forProfile(d, this.session.person));
        const current = kind === "profile" ? snap.profile : snap.events.find(e => e.id === eventId);
        if (!current) throw new Error("Entry not found.");
        if (["delete", "removePhoto", "restore", "attach"].includes(kind) &&
            baseRevision != null && current.revision !== baseRevision)
          throw Error("This log changed. Check the latest entry before continuing.");
        if (kind === "delete" && options?.quickUndo && baseRevision === current.revision &&
            retractOffline(d, current, this.session.person)) return;
        command.expectedRevision = baseRevision ?? current.revision;
      }
      id = command.operationId;
      const offline = kind === "create" && navigator.onLine === false &&
        ["pee", "poop", "meal"].includes(payload.type);
      d.queue.push({
        command,
        ...(offline ? {neverSent: true} : {}),
        person: this.session.person,
        queuedAt: Date.now(),
      });
    });
    this.flush();
    return id;
  }
  async addPhoto(eventId, blob, metadata = null, id = uid(), matches = null) {
    return this.saving(() => this.storeAttachment(eventId, blob, metadata, id, matches));
  }
  async storeAttachment(eventId, blob, metadata, id, matches) {
    if (
      this.view()
        .events.find((e) => e.id === eventId)
        ?.photos?.some((p) => p.id === id)
    )
      return id;
    const session = this.session;
    let attached = false;
    // Store bytes rather than a Blob: WebKit can abort IndexedDB writes of
    // canvas-created Blobs. Existing Blob records remain readable below.
    const stored = { bytes: await blob.arrayBuffer(), type: blob.type };
    this.requireSession(session);
    // Verify the destination against the latest local queue. Store the
    // photo and the command together or leave both stores untouched.
    await this.change(
      (d, tx) => {
        checkTarget(d, eventId, session.person);
        const event = project(forProfile(d, session.person)).events.find(
          (e) => e.id === eventId && !e.deletedAt,
        );
        if (!event)
          throw new Error("The entry was removed. No photo was attached.");
        if (event.photos?.some((p) => p.id === id)) return;
        if (matches && !matches(event))
          throw Error(
            "The care entry changed. Check it before attaching a photo.",
          );
        tx.objectStore("photos").put(stored, `${session.home}/${id}`);
        attached = true;
        d.queue.push({
          command: {
            protocol: 4,
            operationId: uid(),
            kind: "attach",
            eventId,
            expectedRevision: event.revision,
            payload: { photoId: id, metadata },
          },
          person: this.session.person,
          queuedAt: Date.now(),
          upload: id,
        });
      },
      ["homes", "photos"],
    );
    if (attached) this.measure?.("photo");
    this.flush();
    return id;
  }
  async photo(id) {
    const session = this.session;
    this.requireSession(session);
    const local = await new Promise((resolve, reject) => {
      const r = this.db
        .transaction("photos")
        .objectStore("photos")
        .get(`${session.home}/${id}`);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    this.requireSession(session);
    if (local?.bytes instanceof ArrayBuffer)
      return new Blob([local.bytes], { type: local.type });
    if (local) return local;
    const remote = await this.request("photo", { extra: `&id=${encodeURIComponent(id)}` });
    this.requireSession(session);
    return remote;
  }
  // Removing an acknowledged operation and installing its snapshot is one
  // IndexedDB transaction. A missed base or a different tab's intervening
  // write falls back to one complete read, without resending the command.
  async accept(reply, operationId) {
    const session = this.session;
    const install = (data) => this.change(d => {
      d.snapshot = mergeSnapshot(d.snapshot,data);
      if (operationId)
        d.queue = d.queue.filter(q => q.command.operationId !== operationId);
    });
    try {
      await install(reply);
    } catch (error) {
      if (!reply?.delta || !(error instanceof SnapshotMismatch)) throw error;
      this.requireSession(session);
      const full = await this.request("snapshot");
      this.requireSession(session);
      if (full.delta || full.unchanged || full.revision < reply.revision) throw error;
      await install(full);
    }
  }
  async refresh() {
    const session = this.session;
    if (!session) return;
    const requested=this.data.snapshot;
    const data = await this.request("snapshot", {
      extra: syncQuery(requested),
    });
    // A late poll must not copy one home's response into a newer session.
    if (this.session !== session) return;
    // A different tab may have moved forward in the meantime. Only a
    // response older than the revision actually requested is a rollback.
    if (!Number.isSafeInteger(data.revision) || data.revision<requested.revision ||
        (data.unchanged && data.revision!==requested.revision))
      throw Error("The shared log could not confirm the version on this phone. Your changes are still here.");
    if (!data.unchanged) await this.accept(data);
    if (this.session !== session) return;
    this.lastChecked = Date.now();
    this.needsCheck = false;
    this.lastError = "";
    this.emit();
  }
  async flush() {
    if (!this.session || this.busy || !this.currentTab()) return;
    if (!navigator.onLine) {
      this.lastError = "You’re offline. Saved actions will sync when you reconnect.";
      this.emit();
      return;
    }
    const session = this.session;
    this.busy = true;
    this.emit();
    const run = async () => {
      if (session !== this.session) return;
      await this.refresh();
      if (session !== this.session) return;
      // An unchanged poll with an empty outbox should leave the view intact.
      // BroadcastChannel already delivers writes by the other tabs. Keep the
      // disk check for browsers without it and re-read under the cross-tab
      // lock whenever there is actual work to claim.
      if (this.channel && !this.data.queue.length &&
          (!this.data.legacy || this.data.legacy.archived)) return;
      const stored = await this.read();
      if (session !== this.session) return;
      this.data = stored;
      if (this.data.legacy && !this.data.legacy.archived) {
        const legacy = this.data.legacy;
        await this.request("archive", {
          method: "POST",
          value: { events: legacy.events, capturedAt: legacy.capturedAt },
        });
        if (session !== this.session) return;
        await this.change((d) => {
          d.legacy.archived = true;
        });
      }
      for (let count = 0; count < 40; count++) {
        if (session !== this.session) return;
        // Both the initial read and every local transaction return the
        // entire latest queue. Avoid cloning the snapshot again between items.
        const item = nextChange(this.data.queue, session.person);
        if (!item) break;
        if (item.neverSent) {
          // Claim on disk before the first attempt. If another tab just
          // undid it, the following iteration finds no command. Even a
          // crash or a lost receipt can no longer look like a local undo.
          await this.change(d => {
            const first = nextChange(d.queue, session.person);
            if (first?.neverSent) delete first.neverSent;
          });
          continue;
        }
        try {
          if (item.upload) {
            const raw = await this.photo(item.upload);
            if (session !== this.session) return;
            await this.request("photo", {
              method: "PUT", raw,
              extra: `&id=${item.upload}`,
            });
          }
          if (session !== this.session) return;
          const data = await this.request("command", {
            method: "POST",
            value: item.command,
            extra: syncQuery(this.data.snapshot),
          });
          if (session !== this.session) return;
          if (
            !data.receipt ||
            data.receipt.operationId !== item.command.operationId
          )
            throw new Error(
              "Waiting for confirmation. Your action remains pending.",
            );
          await this.accept(data, item.command.operationId);
          if (session !== this.session) return;
          if (
            item.person === this.session.person &&
            Number.isFinite(item.queuedAt)
          ) {
            const delay = Date.now() - item.queuedAt;
            this.measure?.(
              delay < 5000
                ? "sync_fast"
                : delay < 60000
                  ? "sync_wait"
                  : "sync_slow",
            );
          }
          this.lastError = "";
          this.lastChecked = Date.now();
          this.needsCheck = false;
        } catch (err) {
          if (session !== this.session) return;
          if ([400, 404, 409, 413, 415].includes(err.status)) {
            if (item.person === this.session.person)
              this.measure?.("sync_blocked");
            await this.change((d) => {
              const q = d.queue.find(
                (q) => q.command.operationId === item.command.operationId,
              );
              if (q) {
                q.error = err.message;
                q.current = err.current || null;
              }
            });
          } else throw err;
        }
      }
    };
    try {
      // Release the lock between batches. A long offline queue, or a tap
      // during the last request, should not wait for the next 15-second poll.
      do {
        if (navigator.locks)
          await navigator.locks.request(`winnie-sync-${session.home}`, run);
        else await run();
        if (this.session !== session) return;
      } while (navigator.onLine && nextChange(this.data.queue, session.person));
      if (this.syncInterrupted) this.measure?.("sync_recovery");
      this.syncInterrupted = false;
    } catch (err) {
      if (this.session !== session) return;
      if (!this.syncInterrupted) this.measure?.("sync_failure");
      this.syncInterrupted = true;
      this.lastError = err.message;
    } finally {
      this.busy = false;
      this.emit();
      if (this.session && this.session !== session) void this.flush();
    }
  }
  async resolve(id, keepMine, seenRevision) {
    await this.change((d) => {
      const item = d.queue.find((q) => q.command.operationId === id);
      if (!item?.error) throw Error("This change was already reviewed.");
      if (item.person && item.person !== this.session.person)
        throw Error("Switch to the person who saved this change to review it.");
      const c = item.command, current = reviewEntry(d, item);
      const related = d.queue.filter(q => q.command.eventId === c.eventId);
      if (related[0] !== item)
        throw Error("Finish syncing the previous choice first.");
      if (seenRevision != null && (current?.revision || 0) !== seenRevision)
        throw Error("The shared version changed again. Check the latest entry.");
      const pin = includesNewPin(item, related[1]) ? related[1] : null;
      if (keepMine) {
        const separate = separateCare(item);
        if (
          !current ||
          (current.deletedAt && c.kind !== "restore" && !separate) ||
          (["create", "recover"].includes(c.kind) && !separate)
        )
          throw new Error(
            "Open the shared entry to decide how to keep this information.",
          );
        c.operationId = uid();
        if (separate) {
          delete c.payload.repeatOf;
          const seen = new Map(c.payload.checkedNearby || []);
          seen.set(current.id, current.revision);
          c.payload.checkedNearby = [...seen];
        } else c.expectedRevision = current.revision;
        if (c.kind === "recollect")
          c.payload.previous = current.recollections?.[item.person]?.text || "";
        delete item.error;
        delete item.current;
      } else d.queue = d.queue.filter((q) => q.command.operationId !== id && q !== pin);
      // A choice covers exactly the change that was shown. In particular,
      // "Keep shared version" can never authorize a later queued deletion.
      const next = related[pin ? 2 : 1];
      if (next && !next.error) {
        next.error = "Check this follow-up against the latest shared version.";
        next.followUp = true;
        next.current = (c.kind === "profile" || current?.id === c.eventId) ? current || null : null;
      }
    });
    this.flush();
  }
  async markReviewed(id) {
    await this.change((d) => {
      d.reviewed.push(id);
    });
  }
  async enablePush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window))
      throw new Error(
        "On iPhone, add Winnie to your Home Screen in Safari, then open it there to enable notifications.",
      );
    const permission = await Notification.requestPermission();
    if (permission !== "granted")
      throw new Error(
        "Notifications are off. You can enable them in your phone settings.",
      );
    const registration = await navigator.serviceWorker.ready,
      { publicKey } = await this.request("push-key");
    const key = Uint8Array.from(
      atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
      (c) => c.charCodeAt(0),
    );
    const subscription =
      (await registration.pushManager.getSubscription()) ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      }));
    await this.request("subscription", {
      method: "POST",
      value: { subscription: subscription.toJSON() },
    });
    await this.refresh();
  }
  async pushState() {
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in globalThis &&
      "Notification" in globalThis;
    const registration = supported
      ? await navigator.serviceWorker.getRegistration()
      : null;
    const local = !!(await registration?.pushManager.getSubscription());
    const id = this.session?.token.split(".")[0];
    const server = !!this.data.snapshot.devices?.find(
      (d) => d.id === id && !d.revoked,
    )?.notifications;
    return notificationState({
      supported,
      local,
      server,
      permission: globalThis.Notification?.permission,
    });
  }
  async disablePush() {
    await this.request("subscription", {
      method: "POST",
      value: { subscription: null },
    });
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
    await this.refresh();
  }
}
