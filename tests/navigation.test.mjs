import test from "node:test";
import assert from "node:assert/strict";
import {
  createNavigationStore,
  usageCounts,
  sharedLogging,
  navigationState,
  suggestedShortcut,
} from "../public/navigation.js";

const session = { home: "house", person: "one" };
const now = "2026-01-03";
function memory() {
  const db = new Map();
  return {
    getItem: (key) => db.get(key) ?? null,
    setItem: (key, value) => db.set(key, value),
  };
}
test("navigation counts one open per day, per person and home, across the year", () => {
  const db = memory();
  const store = createNavigationStore(db, session);
  store.update("2025-12-06", { open: "places" });
  store.update("2025-12-07", { open: "plans" });
  store.update(now, { open: "plans" });
  const p = store.update(now, { open: "plans", pin: "places" });
  assert.equal(p.since, "2025-12-07");
  assert.equal(usageCounts(p).plans, 2);
  assert.equal(usageCounts(p).places, 0);
  assert.equal(createNavigationStore(db, session).update(now).pin, "places");
  for (const other of [
    { ...session, person: "two" },
    { ...session, home: "elsewhere" },
  ]) {
    const next = createNavigationStore(db, other).update(now);
    assert.equal(next.pin, null);
    assert.deepEqual(next.days, {});
  }
  const off = store.update(now, { enabled: false });
  assert.deepEqual(off.days, {});
  assert.equal(off.pin, "places");
  assert.equal(off.since, null);
  assert.deepEqual(store.update(now, { open: "places" }).days, {});
  assert.equal(
    store.update("2026-01-09", { enabled: true }).since,
    "2026-01-09",
  );
});
test("optional shortcuts are suggested only for a unique lead on three or more days", () => {
  const store = createNavigationStore(null, session);
  for (const day of ["2026-01-01", "2026-01-02", now]) {
    store.update(day, { open: "logbook" });
    const prefs = store.update(day, { open: "photos" });
    assert.equal(prefs.available, false);
    assert.equal(prefs.pin, null);
    assert.equal(
      suggestedShortcut(usageCounts(prefs)),
      day === now ? "photos" : null,
    );
  }
  const tie = navigationState(
    {
      days: {
        "2026-01-01": ["photos", "plans"],
        "2026-01-02": ["photos", "plans"],
        [now]: ["plans", "photos", "plans"],
      },
    },
    now,
  );
  assert.equal(suggestedShortcut(usageCounts(tie)), null);
});
test("malformed or blocked local storage does not break navigation", () => {
  const db = memory();
  db.setItem("winnie:nav:house:one", "{");
  const store = createNavigationStore(db, session);
  assert.equal(store.update(now).available, true);
  const invalid = navigationState(
    {
      pin: "bad",
      days: {
        [now]: ["today", "menu", "secret", "plans"],
        "2027-01-01": ["places"],
        "2026-01-01": false,
      },
    },
    now,
  );
  assert.deepEqual(invalid.days, { [now]: ["plans"] });
  assert.equal(invalid.pin, null);
  const blocked = createNavigationStore(
    {
      getItem() {
        throw Error();
      },
    },
    session,
  );
  blocked.update(now, { pin: "photos" });
  assert.equal(blocked.update(now).pin, "photos");
});
test("shared logging measures manual saves by creation day, not imports or photo moments", () => {
  const t = Date.parse("2026-01-03T13:00:00-08:00");
  const first = {
    type: "pee",
    source: "manual",
    loggedBy: "one",
    time: t - 3000,
    created: t,
  };
  const rows = [
    {},
    {
      type: "meal",
      loggedBy: "two",
      time: t - 50 * 86400000,
      created: t - 86400000,
    },
    { type: "medication" },
    { type: "moment" },
    { source: "import" },
    { historical: true },
    { loggedBy: null },
    { deletedAt: t },
    { analysisExcluded: true },
    { tags: ["_diagnostic"] },
    { created: t + 1 },
    { time: t + 1 },
    { created: t - 28 * 86400000 },
  ].map((e) => ({ ...first, ...e }));
  assert.deepEqual(sharedLogging(rows, t), { days: 2, core: 2, care: 3 });
});
