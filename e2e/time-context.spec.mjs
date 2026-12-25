import { test, expect } from "@playwright/test";
import { join, code, toast } from "./helpers.mjs";

test("Earlier’s exact meal path keeps familiar food, overlap checks and the chosen timestamp", async ({
  page,
  browser,
}, info) => {
  const at = new Date("2026-12-10T18:32:00-08:00");
  const shared = code(info);
  const other = await browser.newContext(info.project.use);
  try {
    const partner = await other.newPage();
    await partner.clock.setFixedTime(at);
    await join(partner, shared, "kim");
    await partner.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.40");
      await sync.enqueue("create", "test-dinner", {
        type: "meal",
        time: Date.now() - 27 * 60000,
        foods: ["Chicken"],
        who: "us",
      });
    });
    await expect(partner.locator("#sync-status")).toHaveText("Up to date");
    await page.clock.setFixedTime(at);
    await page.addInitScript(() => {
      window.fixes = 0;
      navigator.geolocation.getCurrentPosition = () => window.fixes++;
    });
    const errors = await join(page, shared);
    await page.locator("[data-act=earlier]").click();
    await page.locator("[data-early-type=meal]").click();
    await page.locator('[data-early-ago="30"]').click();
    await page.locator("[data-early-form]").click();
    const exact = page.locator("#meal-exact");
    await expect(exact).toBeVisible();
    await expect(exact).toHaveValue("2026-12-10T18:02");
    await exact.fill("2026-12-10T18:04");
    await page.locator('[data-food="Chicken"]').click();
    await expect(page.locator("#meal-question")).toBeVisible();
    await page.locator("#meal-back").click();
    await expect(exact).toHaveValue("2026-12-10T18:04");
    await page.locator('[data-food="Chicken"]').click();
    await page.locator("#meal-again").click();
    await expect(toast(page)).toContainText("6:04 PM");
    await expect(page.locator("#sync-status")).toHaveText("Up to date");
    const mine = await page.evaluate(async () => {
      const { facts } = await import("/app/services.js?v=4.40");
      return facts().filter(
        (e) => e.type === "meal" && e.loggedBy === "brandon",
      );
    });
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      time: Date.parse("2026-12-10T18:04:00-08:00"),
      foods: ["Chicken"],
      time_precision: "exact",
      retroactive: true,
    });
    expect(await page.evaluate(() => window.fixes)).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test("estimated bathroom logs stay approximate across Today, photo, history and details", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-10T12:11:00-08:00"));
  const errors = await join(page, code(info));
  await page.locator("[data-act=earlier]").click();
  await page.locator("[data-early-type=poop]").click();
  await page.locator('[data-early-ago="5"]').click();
  await page.locator("[data-early-save]").click();
  await expect(page.locator("[data-log=poop]")).toHaveAccessibleName(
    /about 12:06 PM/i,
  );
  await expect(page.locator(".status-entry")).toContainText(/about 5m ago/i);
  await expect(toast(page)).toContainText(/about 12:06 PM/i);
  await page
    .getByRole("button", { name: "Add photo", exact: true })
    .first()
    .click();
  await expect(page.locator("#quick-time")).toContainText("about 12:06 PM");
  await expect(page.locator("#auto-place-status")).toContainText(
    "No new location",
  );
  await page.locator("#dialog-close").click();
  await expect(page.locator("#timeline .entry-time").first()).toContainText(
    "About 12:06 PM",
  );
  await page.locator("#timeline .entry").first().click();
  await expect(page.locator("#detail-time")).toHaveText("About 12:06 PM");
  await page.locator("#dialog-close").click();
  await page.locator("#logbook-tab").click();
  await page.locator("[data-log-filter=poop]").click();
  await expect(page.locator("#story-items .entry-time").first()).toHaveText(
    "About 12:06 PM",
  );
  expect(errors).toEqual([]);
});

test.describe("away from SF", () => {
  test.use({ timezoneId: "America/New_York" });
  test("a travel log follows the phone and keeps its original zone after switching to Pacific", async ({
    page,
  }, info) => {
    await page.clock.setFixedTime(new Date("2026-12-10T23:55:00-08:00"));
    const errors = await join(page, code(info));
    await page.locator("#care-actions [data-log=pee]").click();
    await expect(page.locator("#timeline .entry-time").first()).toHaveText("2:55 AM ET");
    await page.locator("#hud-time").click();
    await page.locator("#main-clock").selectOption("America/Los_Angeles");
    await page.locator("#clock-form .primary").click();
    await expect(page.locator("#timeline .entry-time").first()).toHaveText(
      "11:55 PM PT",
    );
    await expect(page.locator("[data-log=pee] .tm")).toHaveText("11:55 PM");
    await page.locator(".status-entry").click();
    await expect(page.locator(".entry-dates")).toContainText("Dec 11, 2026");
    await expect(page.locator("#detail-time")).toContainText("2:55 AM");
    await expect(page.locator(".record-zone")).toContainText("Dec 10");
    await expect(page.locator(".record-zone")).toContainText("11:55 PM PT");
    await page.locator("#dialog-close").click();
    await page.locator("#logbook-tab").click();
    await expect(
      page.locator(
        '#story-items .entry-time[datetime="2026-12-11T07:55:00.000Z"]',
      ),
    ).toContainText("2:55 AM");
    expect(errors).toEqual([]);
  });
});

test("a record without a clock never gives a made-up time or age on Today", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-10T17:30:00-08:00"));
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    for (const type of ["pee", "meal"])
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time: Date.now() - 60000,
        time_precision: "unknown",
        who: "us",
      });
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await expect(page.locator(".status-entry")).toContainText(/time unknown/i);
  await expect(page.locator("[data-log=pee] .tm")).toHaveText("Today");
  await expect(page.locator("[data-log=pee] .meta")).toHaveText("Time unknown");
  await expect(page.locator("[data-log=meal] .meal-time")).toHaveText("Today");
  await expect(page.locator("[data-log=meal]")).not.toContainText("ago");
  await page.locator(".status-entry").click();
  await expect(page.locator("#detail-time")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("at breakfast yesterday's clocks and people stay visible without filling today's counts", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-12T07:00:00-08:00"));
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    for (const [type, stamp] of [
      ["meal", "18:35"],
      ["poop", "19:00"],
      ["pee", "22:12"],
    ]) {
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time: Date.parse("2026-12-11T" + stamp + ":00-08:00"),
        who: "us",
        time_precision: type === "poop" ? "approx" : "exact",
        ...(type === "meal" ? { foods: ["Chicken"] } : {}),
      });
    }
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  for (const [width, height] of [
    [390, 844],
    [568, 320],
    [669, 951],
    [951, 669],
    [360, 608],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("[data-log=pee] .tm")).toHaveText("10:12 PM");
    await expect(page.locator("[data-log=pee] .meta")).toContainText(
      "Yesterday",
    );
    await expect(page.locator("[data-log=poop] .tm")).toHaveText("≈7:00 PM");
    await expect(page.locator("[data-log=meal] .meal-time")).toHaveText(
      "6:35 PM",
    );
    await expect(page.locator(".previous-meal")).toContainText("Yesterday");
    await expect(page.locator(".previous-meal img")).toBeVisible();
    await expect(page.locator("#day-jump .day-count").first()).toContainText(
      "0",
    );
    await expect
      .poll(() =>
        page.evaluate(() => {
          const nav = document.getElementById("tabbar").getBoundingClientRect();
          const edge = nav.width > nav.height ? nav.top : innerHeight;
          return [
            ...document.querySelectorAll(
              "#care-actions button, #log-row button",
            ),
          ].every(
            (el) =>
              el.getBoundingClientRect().bottom <= edge + 1 &&
              el.scrollWidth - el.clientWidth <= 1,
          );
        }),
      )
      .toBe(true);
  }
  await page.setViewportSize({ width: 1024, height: 720 });
  const previous = page.locator("#console-history button").first();
  await expect(previous).toBeVisible();
  await expect(previous).toContainText("Yesterday");
  await previous.click();
  await expect(page.locator("#dialog-title")).toContainText("Poop");
  await page.locator("#dialog-close").click();
  await page.locator("#care-actions [data-log=pee]").click();
  await expect(page.locator("[data-log=pee] .meta")).toHaveText("Just now");
  expect(errors).toEqual([]);
});
