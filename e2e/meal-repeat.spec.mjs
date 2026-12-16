import { test, expect } from "@playwright/test";
import { code, goMenu, join, toast } from "./helpers.mjs";

const time = new Date("2026-12-05T17:30:00-08:00");
const ready = (page) =>
  expect(page.locator("#sync-status")).toHaveText("Up to date");
const repeat = (page) =>
  page.getByRole("button", { name: "Log Chicken now, same as last meal" });
const regular = (page) => page.locator("#log-row [data-log=meal]");
const mealCount = (page) =>
  page.evaluate(async () => {
    const { facts } = await import("/app/services.js?v=4.36");
    return facts().filter((e) => e.type === "meal" && e.id !== "demo-meal")
      .length;
  });
async function fill(page, shared, food = "Chicken") {
  await page.clock.setFixedTime(time);
  const errors = await join(page, shared);
  await page.evaluate(async (dish) => {
    const { sync } = await import("/app/services.js?v=4.36");
    localStorage.setItem("winnie:auto-place", "off");
    const meal = async (id, ago) =>
      sync.request("command", {
        method: "POST",
        value: {
          protocol: 4,
          kind: "create",
          operationId: "op-" + id,
          eventId: id,
          payload: {
            type: "meal",
            time: Date.now() - ago * 3600000,
            foods: [dish],
            time_precision: "exact",
            who: "us",
          },
        },
      });
    for (let i = 8; i > 0; i--) {
      await meal("morning" + i, i * 24 + 10);
      await meal("evening" + i, i * 24);
    }
    await meal("breakfast", 10);
    await sync.refresh();
  }, food);
  await expect(page.locator("#meal-repeat")).toBeVisible();
  return errors;
}
test("punctuation in a food name cannot split the confirmation or editable time", async ({
  page,
}, info) => {
  const food = "Beef · rice";
  const errors = await fill(page, code(info), food);
  await page.locator("#meal-repeat").click();
  const stamp = page.locator(".toast-time");
  await expect(stamp.locator("b")).toHaveText(food + " logged");
  await expect(stamp.locator("span")).toHaveText("5:30 PM");
  await stamp.click();
  await expect(page.locator("#correct-at")).toHaveValue("2026-12-05T17:30");
  expect(errors).toEqual([]);
});

test("one-tap repeat names the food, logs once and lets Undo restore the shortcut", async ({
  page,
}, info) => {
  const errors = await fill(page, code(info));
  const before = await mealCount(page);
  await repeat(page).click();
  await expect(toast(page)).toContainText("Chicken logged");
  await expect(page.locator("#dialog")).toBeHidden();
  await expect(repeat(page)).toBeHidden();
  await ready(page);
  expect(await mealCount(page)).toEqual(before + 1);
  await page.locator("#undo").click();
  await ready(page);
  await expect(repeat(page)).toBeVisible();
  expect(await mealCount(page)).toEqual(before);
  await regular(page).click();
  await expect(page.locator("#meal-sheet")).toBeVisible();
  await expect(page.locator("[data-food=Chicken]")).toBeVisible();
  expect(errors).toEqual([]);
});
test("household meals can still be logged offline, and the shortcut can be turned off per phone", async ({
  page,
  context,
}, info) => {
  const errors = await fill(page, code(info));
  await context.setOffline(true);
  try {
    await expect(repeat(page)).toBeHidden();
    await regular(page).click();
    await expect(page.locator("#meal-connectivity")).toContainText(
      "may be missing",
    );
    await expect(page.locator("[data-food=Chicken]")).toBeEnabled();
    await page.locator("#dialog-close").click();
  } finally {
    await context.setOffline(false);
  }
  await ready(page);
  await expect(repeat(page)).toBeVisible();
  await regular(page).click();
  await page.locator("#manage-foods").click();
  await page.getByRole("switch", { name: "One-tap meals" }).click();
  await page.locator("#food-options-done").click();
  await page.locator("#dialog-close").click();
  await expect(repeat(page)).toBeHidden();
  await page.reload();
  await ready(page);
  await expect(repeat(page)).toBeHidden();
  await expect(regular(page)).toBeVisible();
  expect(errors).toEqual([]);
});
for (const separate of [false, true]) {
  test(
    "a simultaneous repeat on two phones requires a choice before a second log, separate = " +
      separate,
    async ({ page, browser }, info) => {
      const shared = code(info);
      const errors = await fill(page, shared);
      const other = await browser.newContext({ ...info.project.use });
      try {
        const kim = await other.newPage();
        await kim.clock.setFixedTime(time);
        const second = await join(kim, shared, "kim");
        await kim.evaluate(() =>
          localStorage.setItem("winnie:auto-place", "off"),
        );
        await expect(repeat(kim)).toBeVisible();
        const before = await mealCount(page);
        await Promise.all([repeat(page).click(), repeat(kim).click()]);
        await expect
          .poll(async () =>
            [
              await page.locator("#sync-status").textContent(),
              await kim.locator("#sync-status").textContent(),
            ].sort(),
          )
          .toEqual(["1 to review", "Up to date"]);
        const loser =
          (await page.locator("#sync-status").textContent()) === "1 to review"
            ? page
            : kim;
        await expect(toast(loser)).toContainText("Meal waiting for review");
        await loser
          .getByRole("button", { name: "Check meal", exact: true })
          .click();
        await expect(loser.locator(".change-side.shared")).toContainText(
          "Chicken",
        );
        await expect(loser.locator(".change-side.local")).toContainText(
          "Chicken",
        );
        await loser
          .getByRole("button", {
            name: separate ? "Log separately" : "Keep shared version",
          })
          .click();
        await ready(loser);
        for (const p of [page, kim]) {
          await p.evaluate(async () => {
            const { sync } = await import("/app/services.js?v=4.36");
            await sync.refresh();
          });
          expect(await mealCount(p)).toEqual(before + (separate ? 2 : 1));
        }
        expect(second).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await other.close();
      }
    },
  );
}

test("today’s meals and the two timing charts stay inside the picker and keep an unfinished food", async ({
  page,
}, info) => {
  const errors = await fill(page, code(info));
  await regular(page).click();
  await page.locator("#custom-food [name=food]").fill("Turkey");
  const summary = page.locator("#meal-history summary");
  await expect(summary).toContainText("1 meal today");
  await summary.click();
  await expect(page.locator(".meal-dist")).toHaveCount(2);
  await expect(page.locator(".meal-dist").first()).toContainText("7:30 AM");
  await expect(page.locator(".meal-dist").last()).toContainText("5:30 PM");
  for (const [width, height] of [
    [320, 568],
    [951, 669],
    [669, 951],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.locator("#dialog").evaluate((d) => d.scrollWidth - d.clientWidth),
      )
      .toBeLessThan(2);
  }
  await page.locator('[data-history-meal="breakfast"]').click();
  await expect(page.locator(".entry-detail")).toContainText("Chicken");
  await page.getByRole("button", { name: "Back to meal" }).click();
  await expect(page.locator("#meal-history")).toHaveAttribute("open", "");
  await expect(page.locator("#custom-food [name=food]")).toHaveValue("Turkey");
  await summary.click();
  await page.locator("#meal-change").click();
  await page.locator("[data-meal-ago='30']").click();
  await expect(page.locator("#meal-history")).toBeHidden();
  expect(errors).toEqual([]);
});

test("the activity report distinguishes one visible offer from its tap without storing the food or source", async ({
  page,
}, info) => {
  const errors = await fill(page, code(info));
  const usage = () =>
    page.evaluate(async () => {
      const { readActivity } = await import("/app/activity.js?v=4.36");
      const { rows } = await readActivity();
      const counts = {};
      for (const row of rows)
        for (const [k, v] of Object.entries(row.counts))
          counts[k] = (counts[k] || 0) + v;
      return { counts, rows };
    });
  await expect.poll(async () => (await usage()).counts.seen_repeat).toBe(1);
  expect((await usage()).counts.used_repeat).toBeUndefined();
  await page.setViewportSize({ width: 951, height: 669 });
  await repeat(page).click();
  await ready(page);
  await page.locator("#undo").click();
  await ready(page);
  await expect(repeat(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().setOffline(true);
  await expect(repeat(page)).toBeHidden();
  await page.context().setOffline(false);
  await ready(page);
  await expect(repeat(page)).toBeVisible();
  await regular(page).click();
  await page.locator("#dialog-close").click();
  await page.locator('#week-period [data-period="morning"]').click();
  await page.locator('#week-period [data-period="evening"]').click();
  await goMenu(page, "navigation");
  await page.locator("#activity-open").click();
  await page.locator('[data-report-tab="Features"]').click();
  const signal = page
    .locator(".report-signal")
    .filter({ hasText: "One-tap meal offers" });
  await expect(signal.locator(".signal-counts > span")).toHaveText(["Shown 1", "Used 1"]);
  await expect(page.locator("#report-care .report-line").filter({ hasText: "One tap" }).locator("strong")).toHaveText("1");
  const activity = await usage();
  expect(activity.counts).toMatchObject({
    seen_repeat: 1,
    used_repeat: 1,
    meal_repeat: 1,
    week_evening: 1,
    week_morning: 1,
  });
  expect(JSON.stringify(activity.rows)).not.toMatch(
    /Chicken|breakfast|evening1|winnie-e2e-|brandon|kim/i,
  );
  await page.locator("#menu-back").click();
  await page.locator("#count-opens").click();
  await expect(page.locator("#activity-open")).toHaveCount(0);
  await page.reload();
  await ready(page);
  await repeat(page).click();
  await ready(page);
  expect((await usage()).rows).toEqual([]);
  expect(errors).toEqual([]);
});
