import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";
test("a stalled connection loses the green signal and recovers in open sheets without clearing a meal", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await page.locator("#sync-chip").click();
  await expect(page.locator("#dialog-title")).toHaveText("Up to date");
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.37");
    sync.lastChecked = Date.now() - 29500;
    sync.busy = true;
    sync.emit();
  });
  await expect(page.locator("#sync-status")).toHaveText("Checking");
  await expect(page.locator("#sync-explanation")).toContainText(
    "may be missing",
  );
  await page.locator("#dialog-close").click();
  await page.locator("#log-row [data-log=meal]").click();
  await page.locator("#custom-food input").fill("Chicken");
  await expect(page.locator("#meal-connectivity")).toBeVisible();
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.37");
    sync.busy = false;
    await sync.flush();
  });
  await expect(page.locator("#meal-connectivity")).toBeHidden();
  await expect(page.locator("#custom-food input")).toHaveValue("Chicken");
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  expect(errors).toEqual([]);
});
test("a connection drop is reflected in an already open sync sheet", async ({
  page,
  context,
}, info) => {
  const errors = await join(page, code(info));
  await page.locator("#sync-chip").click();
  await context.setOffline(true);
  await expect(page.locator("#dialog-title")).toHaveText("Offline");
  await expect(page.locator("#sync-explanation")).toContainText("keep logging");
  await context.setOffline(false);
  await expect(page.locator("#dialog-title")).toHaveText("Up to date");
  expect(errors).toEqual([]);
});

test("reconnecting after a short drop waits for the shared phone before showing green", async ({
  page,
  context,
}, info) => {
  const errors = await join(page, code(info));
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await import("/app/services.js?v=4.37")).sync.busy,
      ),
    )
    .toBe(false);
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.37");
    const next = sync.request.bind(sync);
    const pending = new Promise((resolve) => (window.releaseCheck = resolve));
    sync.request = async (...args) => {
      if (args[0] === "snapshot") await pending;
      return next(...args);
    };
  });
  await context.setOffline(true);
  await expect(page.locator("#sync-status")).toHaveText("Offline");
  await context.setOffline(false);
  await expect(page.locator("#sync-status")).toHaveText("Checking");
  await page.locator("#log-row [data-log=meal]").click();
  await expect(page.locator("#meal-connectivity")).toBeVisible();
  await page.evaluate(() => window.releaseCheck());
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await expect(page.locator("#meal-connectivity")).toBeHidden();
  expect(errors).toEqual([]);
});
