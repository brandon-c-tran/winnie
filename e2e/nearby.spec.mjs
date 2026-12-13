import { test, expect } from "@playwright/test";
import { code, join, goMenu } from "./helpers.mjs";

async function add(page, points) {
  await page.evaluate(async (rows) => {
    const { sync } = await import(
      document.querySelector('link[href*="/app/services.js"]').href
    );
    const now = Date.now();
    for (const [minutes, lat, lng, type = "pee", note = ""] of rows) {
      const time = now - minutes * 60000;
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time,
        who: "us",
        time_precision: "exact",
        note,
        placePin: { lat, lng, accuracy: 15, capturedAt: time },
      });
    }
  }, points);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
}
const walks = (page) =>
  page.evaluate(async () => {
    const { sync } = await import(
      document.querySelector('link[href*="/app/services.js"]').href
    );
    return sync.view().events.filter((e) => e.type === "walk" && !e.deletedAt);
  });
test("nearby history uses the saved fix and opens an earlier log without asking for location", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    window.reads = 0;
    navigator.geolocation.getCurrentPosition = () => window.reads++;
  });
  const errors = await join(page, code(info));
  await add(page, [
    [1440, 37.77, -122.4, "pee", "First at the park"],
    [3, 37.7706, -122.4],
  ]);
  await page.locator("#recent-place [data-nearby]").click();
  await expect(page.locator(".spot-intro")).toContainText("1 earlier log");
  await page.locator(".spot-log").click();
  await expect(page.locator("#dialog-content")).toContainText(
    "First at the park",
  );
  expect(await page.evaluate(() => window.reads)).toBe(0);
  expect(errors).toEqual([]);
});
test("walk evidence can be dismissed without creating a walk", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await add(page, [
    [18, 37.77, -122.4],
    [1, 37.774, -122.4, "poop"],
  ]);
  await page.locator("[data-review-walk]").click();
  await expect(page.locator(".spot-pair")).toContainText("Poop");
  await page.locator("#walk-dismiss").click();
  await expect(page.locator("#recent-place")).toBeHidden();
  expect(await walks(page)).toHaveLength(0);
  expect(errors).toEqual([]);
});
test("walk review needs explicit save and creates one completed approximated walk without a new fix", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await add(page, [
    [13, 37.77, -122.4],
    [2, 37.774, -122.4, "poop"],
  ]);
  await page.locator("[data-review-walk]").click();
  await page.locator("#walk-times").click();
  await expect(page.locator("#event-form select[name=type]")).toHaveValue(
    "walk",
  );
  await expect(
    page.locator("#event-form select[name=time_precision]"),
  ).toHaveValue("approx");
  expect(await walks(page)).toHaveLength(0);
  await page.locator("#event-form [type=submit]").click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  await expect(page.locator("#recent-place")).toBeHidden();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const result = await walks(page);
  expect(result).toHaveLength(1);
  expect(result[0].time_precision).toBe("approx");
  expect(result[0].end_time - result[0].time).toBe(11 * 60000);
  expect(result[0].placePin).toBeFalsy();
  expect(result[0].suggestedFrom).toBeUndefined();
  expect(errors).toEqual([]);
});
test("Wrapped has a city-level chapter with direct day replays and no GPS text", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await add(page, [
    [25, 37.7749, -122.4194, "meal"],
    [19, 37.7749, -122.4194],
    [11, 47.6062, -122.3321, "poop", "First in Seattle"],
    [6, 34.0522, -118.2437],
    [1, 45.5152, -122.6784],
  ]);
  await goMenu(page, "insights");
  await expect(page.locator("#wrap-page")).toBeVisible();
  for (
    let i = 0;
    i < 6 &&
    (await page.locator("#wrapped").getAttribute("data-chapter")) !== "places";
    i++
  )
    await page.locator("#wrap-next").click();
  await expect(page.locator("#wrap-story h3")).toHaveText("4 cities");
  await expect(page.locator("#wrap-story")).not.toContainText("122.4194");
  for (const [width, height] of [
    [951, 669],
    [669, 951],
    [812, 375],
    [320, 630],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page
        .locator("#wrap-story")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await page.locator("#wrap-story details").first().locator("summary").click();
  await page.locator(".city-stamp").filter({ hasText: "Seattle" }).click();
  await expect(page.locator("#replay-list [aria-current=step]")).toContainText(
    "First in Seattle",
  );
  await page.locator("#replay-close").click();
  expect(errors).toEqual([]);
});

test("a partner walk arriving during review blocks a duplicate save", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await add(page, [
    [18, 37.77, -122.4],
    [1, 37.774, -122.4, "poop"],
  ]);
  await page.locator("[data-review-walk]").click();
  await page.locator("#walk-times").click();
  await page.evaluate(async () => {
    const { sync } = await import(
      document.querySelector('link[href*="/app/services.js"]').href
    );
    await sync.enqueue("create", crypto.randomUUID(), {
      type: "walk",
      time: Date.now() - 20 * 60000,
      end_time: Date.now() - 30000,
      who: "us",
      time_precision: "exact",
    });
  });
  await page.locator("#event-form [type=submit]").click();
  await expect(page.locator("#form-error")).toContainText("already logged");
  expect(await walks(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("one-tap logging uses its single automatic fix and undo removes the suggestion", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    window.reads = 0;
    navigator.geolocation.getCurrentPosition = (ok) => {
      window.reads++;
      ok({
        coords: { latitude: 37.774, longitude: -122.4, accuracy: 10 },
        timestamp: Date.now(),
      });
    };
  });
  const errors = await join(page, code(info));
  await add(page, [[16, 37.77, -122.4, "poop"]]);
  await page.locator('#care-actions [data-log="pee"]').click();
  await expect(page.locator("[data-review-walk]")).toBeVisible();
  expect(await page.evaluate(() => window.reads)).toBe(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("#recent-place")).toBeHidden();
  expect(await walks(page)).toHaveLength(0);
  expect(await page.evaluate(() => window.reads)).toBe(1);
  expect(errors).toEqual([]);
});

test("first pee comparison and a one-city Wrapped both replay the exact morning", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-08T07:30:00-08:00"));
  const errors = await join(page, code(info));
  const rows = [];
  for (let day = 1; day <= 8; day++) {
    const minutes = day * 1440;
    rows.push([minutes, 37.77, -122.4, "pee", "Start " + day]);
    if (day <= 6)
      rows.push([minutes - 7, 37.77, -122.4, "poop", "Next " + day]);
  }
  rows.push([2, 37.77, -122.4]);
  await add(page, rows);
  const hint = page.locator("[data-spot-morning]");
  await expect(hint).toContainText("6 of 8 mornings");
  await expect(hint).toContainText("7 min median");
  await hint.click();
  const chart = page.locator("#dialog .spot-bars");
  await expect(chart.locator("button").nth(1)).toContainText("6");
  await expect(chart.locator("button").first()).toBeDisabled();
  await page.locator("#dialog .spot-pattern summary").click();
  await chart.locator("button").nth(1).scrollIntoViewIfNeeded();
  const scroll = await page.locator("#dialog").evaluate((el) => el.scrollTop);
  await chart.locator("button").nth(1).click();
  await expect(page.locator("#dialog")).toBeHidden();
  await expect(page.locator("#replay-list [aria-current=step]")).toContainText(
    "Start 1",
  );
  await page.locator("#forward").click();
  await expect(page.locator("#replay-list [aria-current=step]")).toContainText(
    "Next 1",
  );
  await page.locator("#replay-source").click();
  await expect(page.locator("#dialog")).toContainText("Next 1");
  await page.locator("#dialog-close").click();
  await expect(page.locator("#day-replay")).toBeVisible();
  await page.locator("#replay-close").click();
  await expect(chart).toBeVisible();
  await expect(page.locator("#dialog .spot-pattern details")).toHaveAttribute(
    "open",
    "",
  );
  await expect
    .poll(() => page.locator("#dialog").evaluate((el) => el.scrollTop))
    .toBe(scroll);
  await page.locator("#dialog [data-nearby]").click();
  await expect(page.locator(".spot-intro")).toContainText("8 earlier logs");
  await page.locator("#dialog-close").click();
  await goMenu(page, "insights");
  for (
    let i = 0;
    i < 6 &&
    (await page.locator("#wrapped").getAttribute("data-chapter")) !== "spot";
    i++
  )
    await page.locator("#wrap-next").click();
  await expect(page.locator("#wrapped .wrap-hero")).toContainText("8 of 8");
  await page.locator("#wrapped .spot-pattern summary").click();
  await expect(page.locator("#wrapped .spot-days button")).toHaveCount(8);
  for (const [width, height] of [
    [951, 669],
    [669, 951],
    [812, 375],
    [320, 630],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page
        .locator("#wrap-story")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await page.locator("#wrapped .spot-days button").last().click();
  await expect(page.locator("#replay-list [aria-current=step]")).toContainText(
    "Start 8",
  );
  await page.locator("#replay-close").click();
  expect(errors).toEqual([]);
});

test("paired morning chart opens real logs, jumps both ways and never creates a walk", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-10T08:25:00-08:00"));
  const errors = await join(page, code(info));
  const rows = [];
  for (let day = 1; day <= 6; day++) {
    const d = day * 1440;
    rows.push([d, 37.77, -122.4, "pee", "Start " + day]);
    if (day !== 3)
      rows.push([d - 4 - day, 37.771, -122.4, "poop", "End " + day]);
  }
  await add(page, rows);
  const chart = page.locator("#weekly-chart");
  const choice = chart.locator('[data-week-type="pairs"]');
  await choice.click();
  await expect(chart).toContainText("8 min");
  await expect(chart.locator("[data-replay-pair]")).toHaveCount(5);
  await expect(chart.locator(".week-dots button:disabled")).toHaveCount(2);
  await chart.locator('[data-week-type="pee"]').click();
  await expect(chart.locator(".pair-track")).toHaveCount(0);
  await choice.click();
  const pairs = chart.locator("[data-replay-pair]");
  await pairs.last().click();
  const selected = page.locator("#replay-list [aria-current=step]");
  await expect(selected).toContainText("Start 1");
  const jump = page.locator("#replay-match");
  await expect(jump).toContainText("5 min later");
  await jump.click();
  await expect(selected).toContainText("End 1");
  await expect(selected).toContainText("Pins about 110 m apart");
  await expect(jump).toContainText("5 min earlier");
  for (const [width, height] of [
    [951, 669],
    [669, 951],
    [812, 375],
    [320, 630],
  ]) {
    await page.setViewportSize({ width, height });
    for (const section of [chart, page.locator(".replay-links")])
      expect(
        await section.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
  }
  await jump.click();
  await expect(selected).toContainText("Start 1");
  await page.keyboard.press("Escape");
  await expect(page.locator("#day-replay")).toBeHidden();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  expect(await walks(page)).toHaveLength(0);
  expect(errors).toEqual([]);
});
