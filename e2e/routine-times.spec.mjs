import { test, expect } from "@playwright/test";
import { code, join, goMenu } from "./helpers.mjs";

async function routine(page, info) {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    const { advanceDay, careDay } = await import("/care-plans.js?v=4.39");
    const { wallInstants } = await import("/photo-metadata.js?v=4.39");
    const rows = [];
    for (let i = 1; i <= 96; i++) {
      if (i === 2) continue;
      const day = advanceDay(careDay(), -i, "day");
      const morning = wallInstants(day + "T07:10", "America/Los_Angeles")[0];
      const time = morning + (i > 28 ? 30 : 0) * 60000;
      for (const type of ["poop", "pee", "meal"])
        for (const pm of [0, 1]) {
          rows.push({
            type,
            id: type + "-" + i + "-" + pm,
            time: time + pm * 12 * 3600000,
            loggedBy: pm ? "kim" : "brandon",
            ...(type === "meal" ? { foods: ["Chicken"] } : {}),
            time_precision: "exact",
            source: "manual",
          });
        }
    }
    await sync.change((d) => {
      d.snapshot.events = rows;
    });
  });
  await goMenu(page, "insights");
  return errors;
}

test("choose a recorded morning or evening, scrub gaps and replay the selected log", async ({
  page,
}, info) => {
  const errors = await routine(page, info);
  await expect(page.locator(".time-change")).toContainText("30m earlier");
  await expect(page.locator("#time-entry")).toContainText("Brandon");
  await page.locator('[data-time-window="evening"]').click();
  await expect(page.locator("#time-entry")).toContainText("Kim");
  await page.locator(".time-scrub").press("Home");
  await expect(page.locator(".time-scrub")).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await page.locator(".time-scrub").press("ArrowRight");
  await expect(page.locator(".time-scrub")).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await page.locator("#time-entry").click();
  await expect(page.locator('[data-edit="poop-26-1"]')).toBeVisible();
  await page.locator("#dialog-close").click();
  await page.locator("#time-play").click();
  await expect(page.locator("#replay-list [aria-current=step]")).toContainText(
    "Poop",
  );
  await page.locator("#replay-close").click();
  await page.locator("#insight-activity").selectOption("meal");
  await expect(page.locator(".logged-foods")).toContainText("Chicken");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator("#insights-year").click();
  await expect(page.locator("#wrapped-view")).toBeVisible();
  await page.locator("#annual-return").click();
  await expect(page.locator(".time-scrub")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("Over time and Compare both reveal their source logs, including on return visits", async ({
  page,
}, info) => {
  const errors = await routine(page, info);
  await page.locator('[data-insights-view="lifetime"]').click();
  await page.locator("#life-chart").selectOption("meal");
  await expect(page.locator(".month-clocks").first()).toBeVisible();
  await page.locator("[data-clock-source]").first().click();
  await page.locator("[data-clock-log]").first().click();
  await expect(page.locator(".entry-detail")).toContainText("Chicken");
  await page.locator(".entry-return").click();
  await expect(page.locator(".clock-list")).toBeVisible();
  await page.locator("#dialog-close").click();
  await page.locator('[data-insights-view="compare"]').click();
  await page.locator("#compare-type").selectOption("meal");
  await expect(page.locator("#compare-result .compare-time")).toHaveCount(2);
  await page.locator(".comparison-values button").first().click();
  await expect(page.locator("#history-type")).toHaveValue("meal");
  await page.locator("#story-back-button").click();
  await expect(page.locator("#compare-result .compare-time")).toHaveCount(2);
  await page.locator('[data-insights-view="recent"]').click();
  await expect(page.locator(".time-scrub")).toBeVisible();
  expect(errors).toEqual([]);
});
