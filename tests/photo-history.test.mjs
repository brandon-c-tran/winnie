import { test } from "node:test";
import assert from "node:assert/strict";
import {
  photoHistory,
  photoPeriod,
  dateMatches,
  previousMeal,
} from "../public/photo-history.js";

const time = Date.parse("2026-12-01T08:42:00-08:00");
const meal = {
  id: "1",
  type: "meal",
  time: time - 12 * 3600000,
  foods: ["Salmon"],
};
const record = {
  id: "2",
  type: "poop",
  time,
  photos: [
    { id: "private" },
    {
      id: "kept",
      keepsake: true,
      metadata: { capturedAt: time - 36000000, wall: "2026-11-30T22:42" },
    },
  ],
};
test("an attachment has a care day and a separate, explicitly chosen memory day", () => {
  const events = [record, { ...record, deletedAt: time }, meal];
  const album = photoHistory(events);
  assert.deepEqual(
    album.map((p) => [p.photo.id, p.day]),
    [["kept", "2026-11-30"]],
  );
  const care = photoHistory(events, { care: true });
  assert.deepEqual(
    care.map((p) => [p.photo.id, p.day]),
    [
      ["private", "2026-12-01"],
      ["kept", "2026-12-01"],
    ],
  );
  assert.deepEqual(photoHistory(events, { care: true, type: "meal" }), []);
  assert.deepEqual(
    photoHistory(events, { collection: new Set(["private"]) }),
    [],
  );
  assert.deepEqual(photoPeriod(album, "2026-12"), {
    months: ["2026-11"],
    rows: [],
  });
  assert.equal(dateMatches("2026-11-30", "november"), true);
  assert.equal(dateMatches("2026-11-30", "16 months"), true);
});

test("a travel photo sorts under its actual calendar day, even across the date line", () => {
  const events = ["2025-12-31", "2026-01-01", "2025-12-01"].map((day, i) => ({
    type: "moment",
    time: time - i,
    photos: [{ id: String(i), metadata: { wall: day + "T01:25" } }],
  }));
  const rows = photoHistory(events);
  assert.deepEqual(
    rows.map((row) => row.photo.id),
    ["1", "0", "2"],
  );
  const period = photoPeriod(rows, "2025-12");
  assert.deepEqual(period.months, ["2026-01", "2025-12"]);
  assert.deepEqual(
    period.rows.map((row) => row.photo.id),
    ["0", "2"],
  );
});

test("photo context uses only the last logged meal and never infers through an uncertain record", () => {
  const other = { ...meal, time: time - 60000, foods: ["Chicken"] };
  assert.equal(previousMeal([record, meal, other], record), other);
  const uncertain = { ...meal, time: meal.time - 60000, time_precision: "date" };
  assert.equal(previousMeal([meal, uncertain], record), null);
  assert.equal(previousMeal([other, uncertain], record), other);
  assert.equal(
    previousMeal([{ ...other, deletedAt: time }, meal], record),
    meal,
  );
  assert.equal(previousMeal([meal], { ...record, type: "pee" }), null);
  assert.equal(
    previousMeal([meal], { ...record, time_precision: "date" }),
    null,
  );
  assert.equal(
    previousMeal([meal], { ...record, time_precision: "approx" }),
    null,
  );
  assert.equal(
    previousMeal([meal], { ...record, time: time + 14 * 3600000 }),
    null,
  );
  for (const patch of [
    { foods: [] },
    { time },
    { time_precision: "unknown" },
    { time_precision: "approx" },
    { provenance: { uncertainType: true } },
  ])
    assert.equal(previousMeal([meal, { ...other, ...patch }], record), null);
  assert.equal(
    previousMeal([other, { ...other, foods: ["Lamb"] }], record),
    null,
  );
});
