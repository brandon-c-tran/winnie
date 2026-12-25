import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  PACIFIC,
  CENTRAL,
  MOUNTAIN,
  partsAt,
  resolveClocks,
  convertedTime,
  midnight,
  offsetMinutes,
  wallTime,
  wallInstants,
  setClocks,
  validZone,
} from "../public/time-zone.js";
import { notification } from "../netlify/lib/push.mjs";

test("phone first, Pacific alongside it, user overrides and invalid saved options", () => {
  for (const device of [
    CENTRAL,
    MOUNTAIN,
    "Asia/Kathmandu",
    "America/New_York",
  ]) {
    assert.equal(resolveClocks({}, device).zone, device);
    assert.equal(resolveClocks({}, device).other, PACIFIC);
    assert.equal(resolveClocks({ primary: PACIFIC }, device).other, device);
    assert.equal(resolveClocks({ secondary: "off" }, device).other, null);
    assert.equal(resolveClocks({ secondary: device }, device).other, null);
    assert.equal(
      resolveClocks({ primary: CENTRAL, secondary: "phone" }, device).other,
      device === CENTRAL ? null : device,
    );
  }
  assert.equal(resolveClocks(null, PACIFIC).other, null);
  assert.equal(
    resolveClocks({ primary: "America/Not_a_zone", secondary: 4 }, CENTRAL)
      .zone,
    CENTRAL,
  );
  assert.equal(validZone("<img>"), false);
});

test("Central and Pacific can disagree on a date and an edition without changing an instant", () => {
  const when = Date.parse("2027-01-01T00:55:00-06:00");
  setClocks({}, CENTRAL);
  assert.deepEqual(partsAt(when), { day: "2027-01-01", minute: 55 });
  assert.equal(convertedTime(when, PACIFIC), "Dec 31, 10:55 PM PT");
  setClocks({ primary: PACIFIC }, CENTRAL);
  assert.deepEqual(partsAt(when), { day: "2026-12-31", minute: 1375 });
  assert.equal(wallTime(when, MOUNTAIN), "2026-12-31T23:55");
  assert.equal(offsetMinutes(when, "Asia/Kathmandu"), 345);
  assert.equal(offsetMinutes(when, "Australia/Adelaide"), 630);
  assert.equal(
    midnight("2027-01-01", CENTRAL),
    Date.parse("2027-01-01T06:00Z"),
  );
});

test("DST skips, repeated hours, partial hours and date-line changes use real offsets", () => {
  assert.deepEqual(wallInstants("2026-03-08T02:35", CENTRAL), []);
  const fold = wallInstants("2026-11-01T01:35", CENTRAL);
  assert.deepEqual(fold, [
    Date.parse("2026-11-01T06:35Z"),
    Date.parse("2026-11-01T07:35Z"),
  ]);
  assert.equal(
    midnight("2026-03-09", CENTRAL) - midnight("2026-03-08", CENTRAL),
    23 * 3600000,
  );
  assert.equal(
    midnight("2026-11-02", CENTRAL) - midnight("2026-11-01", CENTRAL),
    25 * 3600000,
  );
  assert.equal(
    midnight("2026-04-06", "Australia/Lord_Howe") -
      midnight("2026-04-05", "Australia/Lord_Howe"),
    24.5 * 3600000,
  );
  assert.equal(
    midnight("2011-12-30", "Pacific/Apia"),
    midnight("2011-12-31", "Pacific/Apia"),
  );
  assert.deepEqual(wallInstants("2026-02-30T01:35", CENTRAL), []);
  assert.deepEqual(wallInstants("2026-12-10T10:35", "Mars/Base"), []);
});

test("recipient push time uses the receiving device, and older payloads still work", async () => {
  const instant = Date.parse("2026-12-10T23:47:00-08:00");
  const job = {
    time: instant,
    type: "pee",
    action: "logged",
    eventId: "123",
    person: "kim",
  };
  const hooks = {},
    received = [];
  const self = {
    addEventListener: (event, handler) => (hooks[event] = handler),
    registration: {
      showNotification: (title, options) =>
        received.push({ title, ...options }),
    },
  };
  class PhoneDate extends Date {
    toLocaleString(locale, options) {
      return super.toLocaleString(locale, { ...options, timeZone: CENTRAL });
    }
  }
  runInNewContext(
    readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"),
    { self, Date: PhoneDate },
  );
  const push = async (data) => {
    let done;
    hooks.push({
      data: { json: () => data },
      waitUntil: (value) => (done = value),
    });
    await done;
  };
  const payload = notification(job);
  assert.match(payload.body, /Dec 10.*11:47 PM PST/);
  await push(payload);
  await push(notification({ ...job, kind: "react", emoji: "heart" }));
  await push({ title: "Winnie", body: "A previous message" });
  assert.match(received[0].body, /Dec 11.*1:47 AM CST/);
  assert.match(received[1].body, /To Winnie's.*Dec 11.*1:47 AM CST/);
  assert.equal(received[2].body, "A previous message");
});
