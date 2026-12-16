import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { code, join, goMenu, goTimeline } from "./helpers.mjs";
async function read(page) {
  return page.evaluate(async () => {
    const { readActivity } = await import("/app/activity.js?v=4.36");
    const state = await readActivity();
    const total = {};
    for (const row of state.rows)
      for (const [key, n] of Object.entries(row.counts))
        total[key] = (total[key] || 0) + n;
    return { ...state, total };
  });
}
async function show(page) {
  await goMenu(page, "navigation");
  await page.locator("#activity-open").click();
  await expect(page.locator(".report-stats")).toBeVisible();
}
test("activity follows a local save, Undo and search without exporting the input", async ({
  page,
}, info) => {
  const secret = code(info);
  const errors = await join(page, secret);
  await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
  await page.locator('#care-actions [data-log="pee"]').click();
  await page.locator("#undo").click();
  await expect(page.locator("#toast-text")).toHaveText("Undone");
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await goTimeline(page);
  await page.locator("#story-search").fill("Zanzibar.Private.37.7749");
  await expect.poll(async () => (await read(page)).total.no_results).toBe(1);
  await show(page);
  const { available, total } = await read(page);
  expect(available).toBe(true);
  expect(total.use_logbook).toBeGreaterThanOrEqual(1);
  expect(total).toMatchObject({
    session: 1,
    created: 1,
    pee: 1,
    quick: 1,
    deleted: 1,
    undo: 1,
    open_logbook: 1,
    search: 1,
    no_results: 1,
  });
  expect(
    (total.sync_fast || 0) + (total.sync_wait || 0) + (total.sync_slow || 0),
  ).toBe(2);
  for (const type of ["json", "csv"]) {
    const dl = page.waitForEvent("download");
    await page.locator('[data-export="' + type + '"]').click();
    const file = await dl;
    const data = await readFile(await file.path(), "utf8");
    expect(data).not.toMatch(
      /Zanzibar|37\.7749|brandon|X-Winnie-Home|token|winnie-e2e-/i,
    );
    if (type === "json")
      expect(JSON.parse(data).rows[0].counts.created).toBe(1);
    else expect(data).toContain(",created,1");
  }
  await page.locator("#menu-back").click();
  await page.locator("#count-opens").click();
  await expect(page.locator("#activity-open")).toHaveCount(0);
  await page.reload();
  await goTimeline(page);
  expect((await read(page)).enabled).toBe(false);
  await goMenu(page, "navigation");
  await page.locator("#count-opens").click();
  const reset = await read(page);
  expect(reset.enabled).toBe(true);
  expect(reset.total.created).toBeUndefined();
  expect(reset.total.open_logbook).toBeUndefined();
  expect(errors).toEqual([]);
});
test("walk suggestion impressions, reviews and successful saves are distinct and stable across renders", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.36");
    for (const [mins, lat, type] of [
      [18, 37.77, "pee"],
      [1, 37.774, "poop"],
    ]) {
      const time = Date.now() - mins * 60000;
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time,
        who: "us",
        time_precision: "exact",
        note: "secret street",
        placePin: { lat, lng: -122.4, accuracy: 11, capturedAt: time },
      });
    }
  });
  const suggestion = page.locator("[data-review-walk]");
  await suggestion.scrollIntoViewIfNeeded();
  await expect.poll(async () => (await read(page)).total.seen_walk).toBe(1);
  expect((await read(page)).total.used_walk).toBeUndefined();
  await page.evaluate(async () => {
    const { render } = await import("/app/today.js?v=4.36");
    render();
    render();
  });
  await suggestion.click();
  await page.locator("#dialog-close").click();
  await suggestion.click();
  await page.locator("#walk-times").click();
  await page.locator("#event-form [type=submit]").click();
  await expect(page.locator("#dialog")).toBeHidden();
  const data = await read(page);
  expect(data.total).toMatchObject({
    seen_walk: 1,
    used_walk: 1,
    walk_review: 1,
    walk_saved: 1,
    walk: 1,
  });
  expect(JSON.stringify(data.rows)).not.toMatch(/secret|37\.77|122\.4|street/);
  expect(errors).toEqual([]);
});
test("sharing needs a tap and disabling activity closes a report in another tab", async ({
  page,
  context,
}, info) => {
  const errors = await join(page, code(info));
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator("#today-view")).toBeVisible();
  await other.evaluate(() => {
    window.sharedReports = [];
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }) => files.length === 1 },
      share: {
        value: async ({ files }) =>
          window.sharedReports.push(await files[0].text()),
      },
    });
  });
  await show(other);
  expect(await other.evaluate(() => window.sharedReports.length)).toBe(0);
  await other.locator('[data-export="share"]').click();
  await expect(other.locator("#export-state")).toHaveText("Report shared.");
  const [file] = await other.evaluate(() => window.sharedReports);
  expect(JSON.parse(file).schema).toBe("winnie.activity.v1");
  expect(file).not.toContain("winnie-e2e");
  await goMenu(page, "navigation");
  await page.locator("#count-opens").click();
  await expect(other.locator("#nav-menu")).toBeHidden();
  await expect(other.locator("[data-export]")).toHaveCount(0);
  await goTimeline(other);
  expect((await read(other)).enabled).toBe(false);
  await page.locator("#count-opens").click();
  await expect.poll(async () => (await read(other)).enabled).toBe(true);
  expect((await read(other)).total.open_logbook).toBeUndefined();
  await other.close();
  expect(errors).toEqual([]);
});
test("usage report stays readable in all layouts and after a reload", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await goMenu(page, "insights");
  // The page stays interactive while the local count commits. Reload after
  // the first read so WebKit doesn't tear down an in-flight transaction.
  expect((await read(page)).total.open_insights).toBe(1);
  await page.reload();
  await show(page);
  await page.emulateMedia({ colorScheme: "dark" });
  for (const [width, height] of [
    [951, 669],
    [669, 951],
    [812, 375],
    [320, 630],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ["Overview", "Features", "Reliability"]) {
      await page.locator('[data-report-tab="' + name + '"]').click();
      await page.locator('[data-period="90"]').click();
      expect(
        await page
          .locator("#nav-menu")
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
  }
  const { total } = await read(page);
  expect(total.open_insights).toBe(1);
  expect(total.launch).toBe(2);
  expect(errors).toEqual([]);
});
