import { test, expect } from "@playwright/test";
import { code, goMenu, join } from "./helpers.mjs";
import { asOf, readerFixture } from "./reader-fixture.mjs";

test.use({ timezoneId: "America/Chicago" });

async function checkType(page, selector, minimum) {
  const elements = page.locator(selector);
  await expect(elements.first()).toBeVisible();
  const issues = await elements.evaluateAll((items, min) => {
    return items.flatMap((item) => {
      if (!item.getClientRects().length) return [];
      const style = getComputedStyle(item);
      if (
        !/Pixelify/i.test(style.fontFamily) &&
        parseFloat(style.fontSize) >= min
      )
        return [];
      return [
        [
          item.textContent.trim().slice(0, 30),
          style.fontFamily,
          style.fontSize,
        ],
      ];
    });
  }, minimum);
  expect(issues, selector).toEqual([]);
}

test("both clocks and approximate log times stay readable through rotation", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-27T00:48:00-06:00"));
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.41");
    for (const type of ["pee", "poop", "meal"]) {
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time: Date.now() - 22 * 60000,
        time_precision: "approx",
        who: "us",
        ...(type === "meal" ? { foods: ["Beef", "Rice"] } : {}),
      });
    }
    await document.fonts.ready;
  });
  await expect(page.locator(".meal-time")).toHaveText("≈12:26 AM");
  await expect(page.locator(".meal-chip")).toHaveAccessibleName(
    /About 12:26 AM/i,
  );
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await expect(page.locator("#hud-time span")).toContainText("CT");
  await expect(page.locator("#hud-time small")).toContainText("PT");
  await checkType(
    page,
    "#hud-time span, #hud-time small, #hud-time small b",
    12,
  );
  await checkType(page, ".tile .nm, .tile .tm, .meal-time", 15);
  await checkType(page, ".tile .meta, .tile-person, #tabbar button", 13);
  for (const [width, height] of [
    [320, 568],
    [366, 749],
    [390, 844],
    [500, 890],
    [640, 520],
    [660, 605],
    [667, 375],
    [740, 520],
    [951, 669],
  ]) {
    await page.setViewportSize({ width, height });
    const times = page.locator(".tile .tm, .meal-time");
    await expect(times).toHaveCount(3);
    await expect
      .poll(
        () =>
          times.evaluateAll((items) => {
            return items
              .filter((item) => {
                const range = document.createRange();
                range.selectNodeContents(item);
                const style = getComputedStyle(item);
                return (
                  range.getClientRects().length !== 1 ||
                  !style.fontVariantNumeric.includes("tabular-nums") ||
                  item.scrollWidth > item.clientWidth + 1
                );
              })
              .map((item) => ({
                role: item.className,
                size: getComputedStyle(item).fontSize,
                width: item.clientWidth,
                height: item.clientHeight,
              }));
          }),
        { message: `${width}×${height} log times` },
      )
      .toEqual([]);
    await checkType(page, "#tabbar button", 12);
  }
  expect(errors).toEqual([]);
});

test("Insights, Wrapped and saved cards work even if the bundled fonts fail", async ({
  page,
}, info) => {
  await page.route("**/fonts/*.woff2", (route) => route.abort());
  await page.clock.setFixedTime(asOf);
  await page.emulateMedia({ colorScheme: "dark" });
  const errors = await join(page, code(info));
  await readerFixture(page, { photos: true });
  await page.locator("#hud-time").click();
  await checkType(page, "#clock-settings h2, .clock-face strong", 20);
  await checkType(page, "#clock-form select", 16);
  await page.locator("#dialog-close").click();
  await goMenu(page, "insights");
  await checkType(page, "#story-title, .recent-lead h3", 24);
  await checkType(page, ".recent-lead p, .rhythm-toolbar select", 16);
  await checkType(page, ".recent-modes button", 14);
  await page.locator("#insights-year").click();
  await checkType(page, "#wrapped .wrap-hero h3", 24);
  await checkType(page, "#wrapped .wrap-hero p, #wrap-year", 15);
  await expect(page.locator("#wrapped .wrap-hero h3")).toHaveCSS(
    "text-shadow",
    "none",
  );
  await page.locator("#annual-card").click();
  await expect(page.locator("#save-year-card")).toHaveAttribute(
    "href",
    /^(blob:|data:image)/,
  );
  expect(errors).toEqual([]);
});
