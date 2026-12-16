import { test, expect } from "@playwright/test";
import { join, code, toast } from "./helpers.mjs";

const openMeal = (page) => page.locator('#log-row [data-log="meal"]').click();
const syncPage = async (page) =>
  page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.37");
    await sync.refresh();
  });
async function meals(page) {
  return page.evaluate(async () => {
    const { facts } = await import("/app/services.js?v=4.37");
    return facts().filter((e) => e.type === "meal" && e.id !== "demo-meal");
  });
}
const submit = (page) => page.locator('#custom-food [type="submit"]').click();

test("Earlier keeps the chosen time, food, and approximate flag across midnight without capturing today's position", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-10T00:04:53-08:00"));
  await page.addInitScript(() => {
    window.positions = 0;
    navigator.geolocation.getCurrentPosition = () => window.positions++;
  });
  const errors = await join(page, code(info));
  await page.locator('[data-act="earlier"]').click();
  await page.locator('[data-early-type="meal"]').click();
  await page.locator('[data-early-ago="5"]').click();
  await page.locator("[data-early-save]").click();
  await expect(page.locator("#meal-at")).toContainText("Yesterday");
  await expect(page.locator("#meal-at")).toContainText("11:59 PM");
  await page.clock.setFixedTime(new Date("2026-12-10T00:09:00-08:00"));
  await page.locator("#custom-food input").fill("Salmon");
  await submit(page);
  await expect(toast(page)).toContainText("11:59 PM");
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const rows = await meals(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    foods: ["Salmon"],
    time: Date.parse("2026-12-09T23:59:53-08:00"),
    time_precision: "approx",
    retroactive: true,
  });
  expect(await page.evaluate(() => window.positions)).toBe(0);
  await openMeal(page);
  await expect(page.locator('[data-food="Salmon"]')).toContainText("yesterday");
  await expect(page.locator("#meal-context")).toContainText(
    "Logged by Brandon",
  );
  await page.locator("#meal-context button").click();
  await expect(page.locator("#dialog-content")).toContainText("Salmon");
  await page.getByRole("button", { name: "Back to meal" }).click();
  await expect(page.locator("#meal-at")).toHaveText("Log a meal now");
  expect(errors).toEqual([]);
});

test("a partner meal arriving in an open picker preserves input and requires an explicit second meal", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const other = await browser.newContext({
    baseURL: info.project.use.baseURL,
    timezoneId: "America/Los_Angeles",
  });
  try {
    const kim = await other.newPage();
    const otherErrors = await join(kim, shared, "kim");
    await openMeal(page);
    await page.locator("#custom-food input").fill("Chicken");
    await openMeal(kim);
    await kim.locator("#custom-food input").fill("Beef");
    await submit(kim);
    await expect(toast(kim)).toContainText("Meal logged");
    await expect(kim.locator("#sync-status")).toHaveText("Up to date");
    await syncPage(page);
    await expect(page.locator("#meal-context")).toContainText("Beef");
    await expect(page.locator("#meal-context")).toContainText("Logged by Kim");
    await expect(page.locator("#custom-food input")).toHaveValue("Chicken");
    await submit(page);
    await expect(page.locator("#meal-check")).toBeVisible();
    expect(await meals(page)).toHaveLength(1);
    await page.locator("#meal-back").click();
    await expect(page.locator("#custom-food input")).toHaveValue("Chicken");
    await submit(page);
    await page.locator("#meal-again").click();
    await expect(toast(page)).toContainText("Meal logged");
    await expect(page.locator("#sync-status")).toHaveText("Up to date");
    await syncPage(kim);
    expect((await meals(kim)).map((e) => e.foods[0]).sort()).toEqual([
      "Beef",
      "Chicken",
    ]);
    await page.locator("#undo").click();
    await expect(toast(page)).toHaveText("Undone");
    await expect(page.locator("#sync-status")).toHaveText("Up to date");
    await syncPage(kim);
    expect((await meals(kim)).map((e) => e.foods[0])).toEqual(["Beef"]);
    expect(otherErrors).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test("selecting a meal time works offline, keeps it through Manage foods and permits a later normal meal", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-11-20T15:22:51-08:00"));
  const errors = await join(page, code(info));
  await page.context().setOffline(true);
  await openMeal(page);
  await page.locator("#meal-change").click();
  await page.locator("#meal-exact").fill("2026-11-20T13:10");
  await page.locator("#meal-exact").blur();
  await expect(page.locator("#meal-at")).toHaveText("Log for 1:10 PM");
  await page.locator("#custom-food input").fill("Turkey");
  await page.locator("#manage-foods").click();
  await page.locator("#food-options-done").click();
  await expect(page.locator("#custom-food input")).toHaveValue("Turkey");
  await expect(page.locator("#meal-at")).toHaveText("Log for 1:10 PM");
  await submit(page);
  await expect(toast(page)).toContainText("1:10 PM");
  await openMeal(page);
  await expect(page.locator("#meal-context")).toContainText("Not sent");
  await expect(page.locator("#meal-at")).toHaveText("Log a meal now");
  await page.locator('[data-food="Turkey"]').click();
  await expect(toast(page)).toContainText("3:22 PM");
  await page.context().setOffline(false);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const rows = await meals(page);
  expect(rows).toHaveLength(2);
  expect(rows[1]).toMatchObject({
    time_precision: "exact",
    time: Date.parse("2026-11-20T13:10:00-08:00"),
    retroactive: true,
  });
  expect(rows[0].retroactive).toBeFalsy();
  expect(errors).toEqual([]);
});
