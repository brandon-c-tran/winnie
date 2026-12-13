import { test, expect } from "@playwright/test";
import { code, join, toast } from "./helpers.mjs";

const read = (page) =>
  page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.35");
    return sync
      .view()
      .events.filter(
        (e) => e.id !== "demo-pee" && e.id !== "demo-meal" && !e.deletedAt,
      );
  });
const confirm = (page) =>
  expect(page.locator("#sync-status")).toHaveText("Up to date");
const fix = (page) =>
  page.addInitScript(() => {
    window.reads = 0;
    navigator.geolocation.getCurrentPosition = (ok) => {
      window.reads++;
      ok({
        coords: { latitude: 37.77, longitude: -122.4, accuracy: 12 },
        timestamp: Date.now(),
      });
    };
  });
const save = "#time-correction [type=submit]";
test("Pee time shortcut keeps one original log through midnight, rotation and reload", async ({
  page,
}, info) => {
  await fix(page);
  const time = new Date("2026-12-11T00:02:29-08:00");
  await page.clock.setFixedTime(time);
  const errors = await join(page, code(info));
  await page.locator('#care-actions [data-log="pee"]').click();
  await expect
    .poll(
      async () =>
        (await read(page)).find((e) => e.time === time.getTime())?.placePin
          ?.accuracy,
    )
    .toBe(12);
  await confirm(page);
  const current = (await read(page)).find((e) => e.time === time.getTime());
  await page.locator(".toast-time").click();
  await expect(page.locator("#keep-place")).toBeChecked();
  await page.locator('[data-shift="15"]').click();
  await expect(page.locator("#time-preview")).toContainText("11:47 PM");
  await expect(page.locator("#time-preview")).toContainText("Dec 10");
  for (const [width, height] of [
    [951, 669],
    [669, 951],
    [812, 375],
    [320, 660],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page
        .locator("#time-correction")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await expect(page.locator('[data-shift="15"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
  await page.locator(save).click();
  await expect(toast(page)).toContainText("Pee time updated");
  await confirm(page);
  expect(await page.evaluate(() => window.reads)).toBe(1);
  await page.reload();
  await confirm(page);
  expect((await read(page)).filter((e) => e.id === current.id)).toEqual([
    expect.objectContaining({
      time: time.getTime() - 15 * 60000,
      retroactive: true,
      time_precision: "approx",
      placePin: current.placePin,
    }),
  ]);
  expect(errors).toEqual([]);
});
test("Poop correction returns to the photo prompt and preserves the selected consistency", async ({
  page,
}, info) => {
  await fix(page);
  const errors = await join(page, code(info));
  await page.locator('#care-actions [data-log="poop"]').click();
  await expect(page.locator("#auto-place-status")).toContainText(
    "Location saved",
  );
  await page.locator('#dialog [data-quality="soft"]').click();
  await confirm(page);
  await page.locator("#quick-time").click();
  await page.locator("#keep-place").uncheck();
  await page.locator('[data-shift="5"]').click();
  await page.locator(save).click();
  await expect(page.locator("#quick-time")).toContainText("about");
  await expect(page.locator('#dialog [data-quality="soft"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("[data-photo-camera]")).toBeVisible();
  await confirm(page);
  const poop = (await read(page)).find((e) => e.type === "poop");
  expect(poop).toMatchObject({
    tags: ["soft"],
    placePin: null,
    retroactive: true,
    time_precision: "approx",
  });
  expect(await page.evaluate(() => window.reads)).toBe(1);
  await page.locator("#undo-quick").click();
  await confirm(page);
  expect((await read(page)).filter((e) => e.id === poop.id)).toHaveLength(0);
  expect(errors).toEqual([]);
});
test("one meal can be corrected offline, then synced once with its food", async ({
  page,
  context,
}, info) => {
  const errors = await join(page, code(info));
  await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
  await context.setOffline(true);
  try {
    await page.locator('[data-log="meal"]').first().click();
    await page.locator("#custom-food input").fill("Turkey");
    await page.locator('#custom-food button[type="submit"]').click();
    await page.locator(".toast-time").click();
    await page.locator("#correct-at").fill("2026-12-10T18:33");
    await page.locator(save).click();
    await expect(toast(page)).toContainText("Meal time updated");
    expect(
      (await read(page)).filter((e) => e.foods?.includes("Turkey")),
    ).toEqual([
      expect.objectContaining({
        time_precision: "exact",
        retroactive: true,
        pending: true,
      }),
    ]);
  } finally {
    await context.setOffline(false);
  }
  await confirm(page);
  await page.reload();
  await confirm(page);
  const time = await page.evaluate(() =>
    new Date("2026-12-10T18:33").getTime(),
  );
  expect((await read(page)).filter((e) => e.foods?.includes("Turkey"))).toEqual(
    [expect.objectContaining({ time, loggedBy: "brandon", revision: 2 })],
  );
  expect(errors).toEqual([]);
});
test("Undo protects a partner's change, and the corrected detail is still editable", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
  const other = await browser.newContext({ ...info.project.use });
  try {
    const kim = await other.newPage();
    const peer = await join(kim, shared, "kim");
    await page.locator('#care-actions [data-log="pee"]').click();
    await expect(toast(page)).toContainText("Pee logged");
    await confirm(page);
    const id = (await read(page)).find((e) => e.type === "pee").id;
    await kim.evaluate(async (id) => {
      const { sync } = await import("/app/services.js?v=4.35");
      await sync.refresh();
      await sync.enqueue("edit", id, { note: "At the gate" });
    }, id);
    await confirm(kim);
    await page.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.35");
      await sync.refresh();
    });
    await page.locator("#undo").click();
    await expect(page.locator(".changed-log")).toContainText("Review");
    await expect(page.locator("#dialog")).toContainText("At the gate");
    await page.locator("#detail-time").click();
    await page.locator('[data-shift="5"]').click();
    await page.locator(save).click();
    await expect(page.locator("#detail-time")).toContainText("About");
    await confirm(page);
    expect((await read(page)).find((e) => e.id === id)).toMatchObject({
      note: "At the gate",
      time_precision: "approx",
    });
    expect(peer).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});
test("Earlier exact time never attaches the phone's current fix, even five minutes ago", async ({
  page,
}, info) => {
  await fix(page);
  const errors = await join(page, code(info));
  await page.locator('#log-row [data-act="earlier"]').click();
  await page.locator('[data-early-type="pee"]').click();
  await page.locator('[data-early-ago="5"]').click();
  await page.locator("[data-early-form]").click();
  await page.locator("#event-form [type=submit]").click();
  await expect(toast(page)).toContainText("Saved");
  await confirm(page);
  expect(await page.evaluate(() => window.reads)).toBe(0);
  expect(
    (await read(page)).find((e) => e.type === "pee")?.placePin,
  ).toBeFalsy();
  expect(errors).toEqual([]);
});

test("a fix arriving while changing the time is shown as optional and can be removed", async ({
  page,
}, info) => {
  await page.addInitScript(
    () =>
      (navigator.geolocation.getCurrentPosition = (ok) => {
        window.sendFix = () =>
          ok({
            coords: { latitude: 37.77, longitude: -122.4, accuracy: 12 },
            timestamp: Date.now(),
          });
      }),
  );
  const errors = await join(page, code(info));
  await page.locator('#care-actions [data-log="pee"]').click();
  await page.locator(".toast-time").click();
  await expect(page.locator("#keep-place")).toBeChecked();
  await page.locator('[data-shift="30"]').click();
  await page.evaluate(() => window.sendFix());
  await expect
    .poll(
      async () =>
        (await read(page)).find((e) => e.type === "pee")?.placePin?.accuracy,
    )
    .toBe(12);
  await page.locator("#keep-place").uncheck();
  await page.locator(save).click();
  await expect(toast(page)).toContainText("Pee time updated");
  await confirm(page);
  expect((await read(page)).find((e) => e.type === "pee")).toMatchObject({
    retroactive: true,
    placePin: null,
  });
  expect(errors).toEqual([]);
});

test("dragging on a tile neither records a pee nor loses the next keyboard activation", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  const tile = page.locator('#care-actions [data-log="pee"]');
  const { x, y } = await tile.boundingBox();
  await page.mouse.move(x + 28, y + 32);
  await page.mouse.down();
  await page.mouse.move(x + 28, y + 56, { steps: 4 });
  await page.waitForTimeout(560);
  await page.mouse.up();
  await expect(page.locator("#dialog")).toBeHidden();
  expect(await read(page)).toEqual([]);
  await tile.click({ delay: 650 });
  await expect(page.locator("#dialog-title")).toHaveText("Log earlier");
  await page.keyboard.press("Escape");
  await expect(page.locator("#dialog")).toBeHidden();
  await tile.focus();
  await page.keyboard.press("Enter");
  await expect(toast(page)).toContainText("Pee logged");
  await confirm(page);
  expect(await read(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a partner sync between press and release cannot swallow a care tap or a hold", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const peer = await browser.newContext(info.project.use);
  try {
    const kim = await peer.newPage();
    const other = await join(kim, shared, "kim");
    for (const p of [page, kim])
      await p.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
    const syncDuring = async (selector, type, hold = false) => {
      const key = await kim.evaluate(async (type) => {
        const { sync } = await import("/app/services.js?v=4.35");
        const id = crypto.randomUUID();
        await sync.enqueue("create", id, {
          type,
          time: Date.now(),
          who: "us",
          time_precision: "exact",
          ...(type === "meal" ? { foods: ["Turkey"] } : {}),
        });
        return id;
      }, type);
      await confirm(kim);
      const button = page.locator(selector);
      await button.scrollIntoViewIfNeeded();
      const box = await button.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      const arrived = await page.evaluate(async (id) => {
        const { sync } = await import("/app/services.js?v=4.35");
        await sync.refresh();
        return sync.view().events.some((e) => e.id === id);
      }, key);
      if (hold) await page.waitForTimeout(530);
      await page.mouse.up();
      expect(arrived).toBe(true);
    };
    await syncDuring('#care-actions [data-log="pee"]', "poop");
    await expect(toast(page)).toContainText("Pee logged", { timeout: 2200 });
    await confirm(page);
    await syncDuring('#log-row [data-log="meal"]', "meal");
    await expect(page.locator("#meal-context")).toContainText("Turkey");
    await page.locator("#dialog-close").click();
    await expect(page.locator("#dialog")).toBeHidden();
    await syncDuring('#care-actions [data-log="poop"]', "pee", true);
    await expect(page.locator("#dialog-title")).toHaveText("Log earlier");
    expect(
      (await read(page))
        .filter((e) => e.loggedBy === "brandon")
        .map((e) => e.type),
    ).toEqual(["pee"]);
    expect(errors).toEqual([]);
    expect(other).toEqual([]);
  } finally {
    await peer.close();
  }
});

test("a double tap makes one log, but explicit Undo or a failed save permits an immediate retry", async ({
  page,
}, info) => {
  // Hold wall time constant so a retry stays inside the accidental double-tap window.
  await page.clock.setFixedTime(new Date("2026-12-12T10:00:00-08:00"));
  const errors = await join(page, code(info));
  const tile = page.locator('#care-actions [data-log="pee"]');
  await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
  await tile.dblclick();
  await confirm(page);
  expect(await read(page)).toHaveLength(1);
  await page.locator("#undo").click();
  await expect(toast(page)).toContainText("Undone");
  expect(await read(page)).toHaveLength(0);
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.35");
    const save = sync.queueCommand.bind(sync);
    sync.queueCommand = (...args) => {
      sync.queueCommand = save;
      throw Error("Test save failed");
    };
  });
  await tile.click();
  await expect(toast(page)).toContainText("Test save failed", {
    timeout: 2100,
  });
  await tile.click();
  await expect(toast(page)).toContainText("Pee logged");
  await confirm(page);
  expect(await read(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Undo offline takes back an unsent log, its pin and consistency before any phone can receive it", async ({
  page,
}, info) => {
  await fix(page);
  const errors = await join(page, code(info));
  const commands = [];
  page.on("request", (req) => {
    if (req.url().includes("action=command"))
      commands.push(req.postDataJSON().kind);
  });
  await page.context().setOffline(true);
  const count = () =>
    page.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.35");
      return (await sync.read()).queue.length;
    });
  await page.locator("#care-actions [data-log=poop]").click();
  await expect(page.locator("#undo-quick")).toBeVisible();
  await page.locator('#dialog [data-quality="firm"]').click();
  await expect.poll(count).toBe(3);
  await page.locator("#undo-quick").click();
  await expect(toast(page)).toContainText("Undone");
  await expect.poll(count, { timeout: 2100 }).toBe(0);
  await expect(page.locator("#dialog")).toBeHidden();
  await page.locator("#care-actions [data-log=pee]").click();
  await expect.poll(count).toBe(2);
  await page.locator("#undo").click();
  await expect(toast(page)).toContainText("Undone");
  await expect.poll(count).toBe(0);
  await page.locator("#log-row [data-log=meal]").click();
  await page.locator("#custom-food input").fill("Chicken");
  await page.locator("#custom-food [type=submit]").click();
  await expect.poll(count).toBe(2);
  await expect(page.locator("#dialog")).toBeHidden();
  await page.locator("#undo").click();
  await expect(toast(page)).toContainText("Undone");
  await expect.poll(count).toBe(0);
  await page.context().setOffline(false);
  await confirm(page);
  await page.reload();
  await confirm(page);
  expect(await read(page)).toEqual([]);
  expect(commands).toEqual([]);
  expect(errors).toEqual([]);
});

test("a retracted offline log cannot be edited or restored from another open window", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  const peer = await page.context().newPage();
  await peer.goto("/");
  await confirm(peer);
  await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
  await page.context().setOffline(true);
  await page.locator('#care-actions [data-log="pee"]').click();
  await expect(
    peer.locator("#care-actions [data-log=pee] .pending-dot"),
  ).toBeVisible();
  await peer.locator(".status-entry").click();
  await expect(peer.locator(".entry-detail")).toContainText("Not sent");
  await page.locator("#undo").click();
  await expect(peer.locator("#dialog-title")).toHaveText("Entry unavailable");
  await expect(
    peer.locator(
      "#dialog [data-restore], #dialog [data-edit], #dialog [data-delete], #dialog [data-photo-camera]",
    ),
  ).toHaveCount(0);
  await page.context().setOffline(false);
  await confirm(peer);
  expect(await read(peer)).toEqual([]);
  expect(errors).toEqual([]);
});
