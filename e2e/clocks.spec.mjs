import { test, expect } from "@playwright/test";
import { join, code, goMenu } from "./helpers.mjs";

test.use({ timezoneId: "America/Chicago" });

async function choose(page, primary, secondary = "auto") {
  await page.locator("#hud-time").click();
  await page.locator("#main-clock").selectOption(primary);
  await page.locator("#second-clock").selectOption(secondary);
  await page.getByRole("button", { name: "Save clocks" }).click();
  await expect(page.locator("#dialog")).toBeHidden();
}

test("Texas clocks agree across logging, handoff dates, replay, year switch and reload", async ({
  page,
}, info) => {
  const time = new Date("2026-12-21T00:25:00-06:00");
  await page.clock.setFixedTime(time);
  const errors = await join(page, code(info));
  const clock = page.locator("#hud-time");
  await expect(clock).toContainText("12:25 AM CT");
  await expect(clock).toContainText("10:25 PM PT");
  await expect(clock).toHaveAccessibleName(/12:25 AM CT 10:25 PM PT/);
  await expect(clock).toHaveAccessibleDescription(
    /Central Dec 21.*Pacific Dec 20/,
  );
  await expect(page.locator("#day-picker")).toHaveValue("2026-12-21");
  await clock.click();
  await expect(page.locator("#clocks-preview")).toContainText("Dec 20 PT");
  await expect(page.locator("#clocks-preview")).toContainText("2 hours ahead");
  await page.locator("#convert-clock summary").click();
  await page.locator("#convert-at").fill("2026-07-01T00:45");
  await expect(page.locator("#clocks-preview")).toContainText("Jun 30 PT");
  await expect(page.locator("#clocks-preview")).toContainText("10:45 PM");
  await page.locator("#clock-now").click();
  await page.locator("#dialog-close").click();
  await page.locator("#care-actions [data-log=pee]").click();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await expect(page.locator("#timeline .entry-time").first()).toHaveText(
    "12:25 AM CT",
  );
  await page.locator("#play-day").click();
  await expect(page.locator("#replay-date")).toContainText("Dec 21");
  await expect(page.locator("#replay-position")).toContainText("12:25 AM");
  await page.locator("#replay-close").click();
  await goMenu(page, "insights");
  await expect(page.locator(".rhythm-period")).toContainText("Central");
  await page.locator("#today-tab").click();
  await choose(page, "America/Los_Angeles");
  await expect(page.locator("#day-picker")).toHaveValue("2026-12-20");
  await expect(page.locator("#timeline .entry-time").first()).toHaveText(
    "10:25 PM PT",
  );
  await page.locator(".status-entry").click();
  await expect(page.locator(".entry-dates")).toContainText("Dec 21, 2026");
  await expect(page.locator(".record-zone")).toContainText(
    "Dec 20, 2026 at 10:25 PM PT",
  );
  await page.locator("#dialog-close").click();
  await page.reload();
  await expect(clock.locator("span")).toHaveText("10:25 PM PT");
  await expect(page.locator("#day-picker")).toHaveValue("2026-12-20");
  await choose(page, "America/Denver", "off");
  await expect(clock).toHaveText("11:25 PM MT");
  await page.locator("#settings").click();
  await page.locator("[data-clock-settings]").click();
  await expect(page.locator("#main-clock")).toHaveValue("America/Denver");
  expect(errors).toEqual([]);
});

test("an exact time on a pinned clock survives offline capture, upload and a switch back", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-19T18:30:00-06:00"));
  const errors = await join(page, code(info));
  await choose(page, "America/Los_Angeles");
  await page.context().setOffline(true);
  await page.locator("[data-act=earlier]").click();
  await page.locator("[data-early-type=pee]").click();
  await page.locator("[data-early-form]").click();
  const field = page.locator("#event-form input[name=time]");
  await expect(field).toHaveValue("2026-12-19T16:15");
  await field.fill("2026-12-19T13:23");
  await expect(page.locator("#event-form .field-clock").first()).toContainText(
    "3:23 PM CT",
  );
  await page.locator("#event-form [type=submit]").click();
  await expect(page.locator("#timeline .entry-time").first()).toContainText(
    "1:23 PM PT",
  );
  await page.context().setOffline(false);
  await expect(page.locator("#sync-status")).toHaveText("Up to date", {
    timeout: 15000,
  });
  await choose(page, "auto");
  await expect(page.locator("#timeline .entry-time").first()).toContainText(
    "3:23 PM CT",
  );
  await page.locator(".status-entry").click();
  await expect(page.locator(".record-zone")).toContainText("3:23 PM CT");
  await expect(page.locator("#detail-time")).toContainText("1:23 PM");
  expect(errors).toEqual([]);
});

test("the exact-time picker blocks skipped hours and lets both fall-back hours be chosen", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-10T23:10:00-06:00"));
  const errors = await join(page, code(info));
  await page.locator("[data-act=earlier]").click();
  await page.locator("[data-early-type=pee]").click();
  await page.locator("[data-early-form]").click();
  const field = page.locator("#event-form input[name=time]");
  await field.fill("2026-03-08T02:20");
  await expect(page.locator(".field-clock").first()).toContainText(
    "doesn’t exist",
  );
  expect(await field.evaluate((i) => i.checkValidity())).toBe(false);
  await field.fill("2026-11-01T01:20");
  const fold = page.locator(".field-fold select");
  await expect(fold).toBeVisible();
  await fold.selectOption({ index: 2 });
  await page.locator("#event-form [type=submit]").click();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await page.locator("#logbook-tab").click();
  await expect(
    page.locator('.entry-time[datetime="2026-11-01T07:20:00.000Z"]'),
  ).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("during the second 1am a correction can reach a later clock minute from the first 1am", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-11-01T01:08:15-06:00"));
  const errors = await join(page, code(info));
  await page.locator("#care-actions [data-log=pee]").click();
  await page.locator(".toast-time").click();
  await page.locator('[data-shift="15"]').click();
  await expect(page.locator("#correct-at")).toHaveValue("2026-11-01T01:53");
  await expect(page.locator(".field-fold select")).toHaveValue(
    String(Date.parse("2026-11-01T01:53:00-05:00")),
  );
  await page.locator("#time-correction [type=submit]").click();
  await expect(page.locator("#time-correction")).toBeHidden();
  await expect(
    page.locator('#timeline .entry-time[datetime="2026-11-01T06:53:15.000Z"]'),
  ).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("clock swap holds the selected instant and shows which date belongs to each clock", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-18T01:07:00-06:00"));
  const errors = await join(page, code(info));
  await expect(page.locator("#hud-time small")).toContainText("−1d");
  await page.locator("#hud-time").click();
  await page.locator("#convert-clock summary").click();
  await page.locator("#convert-at").fill("2026-12-17T00:30");
  await page.locator("#clock-swap").click();
  await expect(page.locator("#convert-at")).toHaveValue("2026-12-16T22:30");
  await expect(page.locator("#main-clock")).toHaveValue("America/Los_Angeles");
  await page.locator("#clock-swap").click();
  await expect(page.locator("#main-clock")).toHaveValue("auto");
  await expect(page.locator("#convert-at")).toHaveValue("2026-12-17T00:30");
  await page.getByRole("button", { name: "Save clocks" }).click();
  await page.context().setOffline(true);
  await expect(page.locator("#hud-time")).toBeVisible();
  await page.locator('[data-act="more"]').click();
  await expect(page.locator("[data-act=start-nap]")).toBeVisible();
  await page.locator("[data-act=start-sleep]").click();
  await expect(page.locator("#room-status")).toContainText("Sleep timer");
  await expect(page.locator("#hud-time")).toBeVisible();
  const entry = await page.evaluate(async () => {
    const { facts } = await import("/app/services.js?v=4.40");
    const row = facts().find((r) => r.type === "slumber");
    return [row.timezone, row.time];
  });
  expect(entry).toEqual([
    "America/Chicago",
    Date.parse("2026-12-18T01:07:00-06:00"),
  ]);
  expect(errors).toEqual([]);
});

test("an instant crosses the year with the main clock while a date-only milestone retains its original day", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2027-01-02T11:00:00-06:00"));
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    const base = {
      time: Date.parse("2027-01-01T00:20:00-06:00"),
      timezone: "America/Chicago",
      loggedBy: "brandon",
      source: "manual",
    };
    await sync.change((d) => {
      d.snapshot.events = [
        {
          ...base,
          id: "firstmeal",
          type: "meal",
          time_precision: "exact",
          foods: ["Duck"],
        },
        {
          ...base,
          id: "newyear",
          type: "moment",
          time_precision: "date",
          milestone: "Happy New Year",
        },
      ];
    });
  });
  await goMenu(page, "insights");
  await page.locator("#insights-year").click();
  await expect(page.locator("#wrap-year option")).toHaveCount(1);
  await expect(page.locator("#wrap-year")).toHaveValue("2027");
  await page.locator("#annual-return").click();
  await page.locator(".rhythm-period [data-clock-settings]").click();
  await page.locator("#main-clock").selectOption("America/Los_Angeles");
  await page.getByRole("button", { name: "Save clocks" }).click();
  await expect(page.locator(".rhythm-period")).toContainText("Pacific");
  await page.locator("#insights-year").click();
  await expect(page.locator("#wrap-year option")).toHaveCount(2);
  await page.locator("#wrap-year").selectOption("2026");
  await expect(page.locator(".year-record")).toHaveCount(1);
  await expect(page.locator(".year-record")).toHaveAttribute(
    "data-replay-day",
    "2026-12-31",
  );
  await page.locator("#wrap-year").selectOption("2027");
  await expect(page.locator(".year-milestone")).toContainText("Happy New Year");
  await expect(page.locator("#wrapped .wrap-example")).toHaveAttribute(
    "data-replay-day",
    "2027-01-01",
  );
  expect(errors).toEqual([]);
});
