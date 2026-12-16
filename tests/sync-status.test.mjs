import assert from "node:assert/strict";
import { test } from "node:test";
import { sharedStatus } from "../public/sync-status.js";
const now = Date.now();
const sync = { data: { queue: [] }, lastChecked: now - 15000 };
test("the shared log is current for at most two polls, including during a slow request", () => {
  const good = sharedStatus(sync, true, now);
  assert.ok(good.current);
  assert.equal(good.expires, now + 15000);
  assert.equal(good.summary, "Up to date");
  for (const delay of [30000, -1, 60000]) {
    const stale = sharedStatus(
      { ...sync, busy: true, lastChecked: now - delay },
      true,
      now,
    );
    assert.equal(stale.current, false);
    assert.equal(stale.summary, "Checking");
    assert.match(stale.message, /missing/);
  }
  assert.equal(
    sharedStatus({ ...sync, lastChecked: 0 }, true, now).current,
    false,
  );
  assert.equal(sharedStatus(sync, false, now).summary, "Offline");
});
test("waiting and blocked saves stay explicit even if the device thinks it's online", () => {
  const waiting = {
    ...sync,
    data: { queue: [{}] },
    lastError: "Transport failure",
  };
  const outage = sharedStatus(waiting, true, now);
  assert.equal(outage.summary, "1 not sent");
  assert.equal(outage.current, false);
  assert.match(outage.message, /saved on this phone/);
  const offline = sharedStatus(waiting, false, now);
  assert.equal(offline.title, "Offline");
  assert.equal(offline.summary, "1 not sent");
  const blocked = sharedStatus(
    { ...waiting, data: { queue: [{ error: "Conflict" }, {}] } },
    false,
    now,
  );
  assert.equal(blocked.summary, "1 to review");
  assert.match(blocked.message, /2 changes/);
  assert.equal(blocked.current, false);
});

test("a previous caregiver's saved work cannot be mistaken for a complete handoff", () => {
  const held = { ...sync, data: { queue: [], heldBy: "kim" } };
  const status = sharedStatus(held, true, now);
  assert.equal(status.current, false);
  assert.equal(status.summary, "Switch profile");
  assert.match(status.message, /switch to Kim/);
  assert.match(sharedStatus(held, false, now).message, /offline/);
});
