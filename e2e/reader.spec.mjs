import { test, expect } from "@playwright/test";
import { join, goMenu, code } from "./helpers.mjs";
import { asOf, readerFixture } from "./reader-fixture.mjs";

test.use({ timezoneId: "America/Chicago" });

async function sample(page, info, opts = {}) {
  if (opts.playback) await page.clock.install({ time: asOf });
  else await page.clock.setFixedTime(asOf);
  const errors = await join(page, code(info));
  await readerFixture(page, opts);
  await goMenu(page, "insights");
  return errors;
}

test("a selected window leads to its precise sources, replay and back without losing the chart", async ({
  page,
}, info) => {
  const errors = await sample(page, info);
  await expect(page.locator(".recent-lead h3")).toHaveText("8am–10am");
  await expect(page.locator("#recent-open")).toContainText("21 logs");
  const chart = page.locator(".recent-bars");
  await chart.press("End");
  await expect(page.locator("#recent-open")).toBeDisabled();
  await chart.press("ArrowLeft");
  await chart.press("ArrowLeft");
  await expect(page.locator("#recent-open")).toContainText("11 logs");
  await page.locator("#recent-open").click();
  const entries = page.locator("[data-source-entry]");
  await expect(entries).toHaveCount(11);
  await expect(entries.first()).toContainText("6:20 PM");
  await expect(entries.first()).toContainText("4:20 PM PT");
  const id = await entries.nth(5).getAttribute("data-source-entry");
  await entries.nth(5).click();
  await expect(page.locator(".entry-detail")).toBeVisible();
  await page.locator(".entry-return").click();
  await expect(entries.nth(5)).toBeFocused();
  await page.locator("[data-source-replay]").nth(5).click();
  await expect(page.locator("#replay-position strong")).toContainText("Poop");
  await page.locator("#replay-close").click();
  await expect(entries.nth(5)).toHaveAttribute("data-source-entry", id);
  await page.locator("#dialog-close").click();
  await expect(chart).toHaveAttribute("aria-valuenow", "10");
  await page.locator("[data-chart-mode=both]").click();
  await expect(page.locator("#recent-open")).toContainText("poop");
  await page.locator("#recent-open").click();
  await expect(entries).toHaveCount(4);
  await page.locator("#dialog-close").click();
  await page.locator("[data-chart-mode=days]").click();
  await page.locator("[data-evidence=series]").click();
  await expect(entries).toHaveCount(30);
  await page.locator("[data-source-more]").click();
  await expect(entries).toHaveCount(32);
  await entries.last().click();
  await page.locator(".entry-return").click();
  await expect(entries.last()).toBeFocused();
  await expect(entries).toHaveCount(32);
  expect(errors).toEqual([]);
});

test("previous-period marks and dates open their own entries without mixing periods", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = await sample(page, info);
  const before = page.locator("#recent-compare");
  const chart = page.locator(".recent-bars");
  const entries = page.locator("[data-source-entry]");
  await expect(chart.locator(".recent-bar b")).toHaveCount(2);
  await expect(before).toContainText("21 of 32 (66%)");
  await before.click();
  await expect(entries).toHaveCount(21);
  await expect(entries.first()).toHaveAttribute(
    "data-source-entry",
    "poop-2026-11-21-0820",
  );
  await page.locator("#dialog-close").click();
  await page.locator("[data-chart-mode=days]").click();
  await expect(before).toBeDisabled();
  await chart.press("ArrowLeft");
  await chart.press("ArrowLeft");
  await expect(before).toContainText("Nov 21");
  await expect(chart).toHaveAttribute(
    "aria-valuetext",
    /Dec 19.*28 days earlier.*Nov 21/,
  );
  await before.click();
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toHaveAttribute(
    "data-source-entry",
    "poop-2026-11-21-1820",
  );
  await page.locator("#dialog-close").click();
  await page.locator("[data-chart-mode=both]").click();
  await expect(before).toBeHidden();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("duration, grooming and meal views show real groups even on the narrow phone", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = await sample(page, info);
  const topic = page.locator("#insight-activity");
  for (const [key, text] of [
    ["meal", "timed meals"],
    ["walk", "Time on walks"],
    ["nights", "Median night interval"],
    ["grooming", "grooming logs"],
  ]) {
    await topic.selectOption(key);
    await expect(page.locator(".recent-lead")).toContainText(text);
    await expect(page.locator(".recent-bars")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (key === "meal") {
      await page
        .locator(".logged-foods [data-evidence]")
        .filter({ hasText: "Beef" })
        .click();
      await expect(page.locator("[data-source-entry]")).toHaveCount(7);
      await expect(page.locator("[data-source-entry]").first()).toContainText(
        "Beef + Rice",
      );
      await page.locator("#dialog-close").click();
    }
    if (key === "walk") {
      await expect(page.locator("#recent-open")).toContainText("41m");
      await page.locator("[data-evidence=walks]").click();
      await expect(page.locator("[data-source-entry]")).toHaveCount(11);
      await page.locator("#dialog-close").click();
    }
  }
  await page.locator(".groomed button").filter({ hasText: "Brush" }).click();
  await expect(page.locator("[data-source-entry]")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("a single day-only meal can be found, without making up a routine", async ({
  page,
}, info) => {
  const errors = await sample(page, info, { few: true });
  await page.locator("#insight-activity").selectOption("meal");
  await page.locator("#pattern-window").selectOption("7");
  await expect(page.locator(".recent-lead")).toContainText("No meals logged");
  await page.locator("[data-insight-days]").click();
  await expect(page.locator("#pattern-window")).toHaveValue("28");
  await expect(page.locator(".recent-lead")).toContainText("1 meal");
  await expect(page.locator(".routine-reader")).toHaveCount(0);
  await expect(page.locator("#recent-compare")).toBeHidden();
  await expect(page.locator(".recent-feature")).toHaveAttribute(
    "data-mode",
    "days",
  );
  await page.locator("#recent-open").click();
  await expect(page.locator("[data-source-entry]")).toContainText(
    "Time unknown",
  );
  await page.locator("#dialog-close").click();
  await page.locator("#insights-year").click();
  await expect(page.locator("#annual-play")).toBeHidden();
  await expect(page.locator("#wrap-story")).toContainText("1 recorded day");
  await expect(page.locator(".year-record")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("month points, missing months and matching frequencies expose just the matching logs", async ({
  page,
}, info) => {
  const errors = await sample(page, info);
  await page.locator("[data-insights-view=lifetime]").click();
  await page.locator("#life-chart").selectOption("walk");
  await expect(page.locator("#month-values")).toContainText("31m");
  await page.locator(".month-points").press("Home");
  await expect(page.locator("[data-month-value]")).toBeDisabled();
  await page.locator("#insight-month").selectOption("2026-11");
  await page.locator("[data-month-value]").click();
  await expect(page.locator("[data-source-entry]")).toHaveCount(11);
  await page.locator("#dialog-close").click();
  await page.locator("[data-insights-view=compare]").click();
  await page.locator("#compare-a").selectOption("2026-11");
  await page.locator("#compare-b").selectOption("2026-12");
  // Both medians are two even though the daily distributions differ.
  await expect(page.locator(".compare-report h3")).toHaveText(
    "Same daily median",
  );
  await expect(
    page.locator('[data-period="2026-12"][data-frequency="3"]'),
  ).toContainText("10 days");
  await page.locator('[data-period="2026-11"][data-frequency="1"]').click();
  await expect(page.locator("[data-source-entry]")).toHaveCount(7);
  await page.locator("#dialog-close").click();
  await page.locator("[data-insights-view=lifetime]").click();
  await expect(page.locator("#insight-month")).toHaveValue("2026-11");
  await page.locator("#month-after").click();
  await expect(page.locator("#insight-month")).toHaveValue("2026-12");
  expect(errors).toEqual([]);
});
