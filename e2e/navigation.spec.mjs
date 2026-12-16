import { test, expect } from "@playwright/test";
import { code, join, goMenu, goTimeline } from "./helpers.mjs";

test("navigation counts days locally, keeps deliberate pins and can forget all counts", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  const tabs = page.locator("#tabbar button:visible");
  await expect(tabs).toHaveText(["Today", "Logbook", "Menu"]);
  await goTimeline(page);
  await goMenu(page, "insights");
  await goTimeline(page);
  await goMenu(page, "insights");
  await goMenu(page, "navigation");
  const row = page.locator(
    '.nav-use-row:has([data-pin-page="insights"]) small',
  );
  await expect(row).toHaveText("1 day");
  await expect(page.locator(".nav-use-row").first()).toContainText("1 day");
  const pin = page.locator('[data-pin-page="insights"]');
  await pin.click();
  await page.locator("#menu-close").click();
  await page.reload();
  await expect(tabs).toHaveText(["Today", "Logbook", "Insights", "Menu"]);
  await page.locator("#shortcut-tab").click();
  await expect(page.locator("#shortcut-tab")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("#story-title")).toHaveText("Insights");
  await goMenu(page, "navigation");
  await page.locator("#count-opens").click();
  await expect(row).toHaveCount(0);
  await page.locator("#menu-back").click();
  await page.locator("#menu-close").click();
  await page.locator("#shortcut-tab").click();
  await goMenu(page, "navigation");
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await page.locator("#count-opens").click();
  await expect(row).toHaveText("0 days");
  await pin.click();
  await page.locator("#menu-close").click();
  await expect(tabs).toHaveText(["Today", "Logbook", "Menu"]);
  await expect(page.locator("#menu-tab")).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(errors).toEqual([]);
});
test("every shortcut reaches its page through rotation and narrow layouts", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await page.emulateMedia({ colorScheme: "dark" });
  for (const [name, target, width, height] of [
    ["timeline", "#timeline-index", 951, 669],
    ["places", "#places-view", 669, 951],
    ["plans", "#plans-view", 812, 375],
    ["photos", "#photo-collection", 320, 630],
    ["insights", "#insights-navigation", 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await goMenu(page, "navigation");
    await page.locator('[data-pin-page="' + name + '"]').click();
    expect(
      await page
        .locator("#nav-menu")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await page.locator("#menu-close").click();
    await page.locator("#shortcut-tab").click();
    await expect(page.locator(target)).toBeVisible();
    await expect(page.locator("#shortcut-tab")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
  await goMenu(page, "settings");
  await expect(page.locator("#dialog")).toBeVisible();
  expect(errors).toEqual([]);
});
test("Logbook combines care type, search and photo evidence, then clears them together", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg"),
    );
    for (const [type, note] of [
      ["meal", "food"],
      ["poop", "park"],
      ["poop", "yard"],
    ]) {
      const id = crypto.randomUUID();
      await sync.enqueue("create", id, {
        type,
        time: Date.now() - 60000,
        note,
      });
      if (note !== "yard") await sync.addPhoto(id, blob);
    }
  });
  await goTimeline(page);
  const total = await page.locator("#story-count").innerText();
  await page.locator("#with-photos").click();
  await expect(page.locator("#story-count")).toHaveText("2 entries");
  await page.locator('[data-log-filter="poop"]').click();
  await expect(page.locator("#story-count")).toHaveText("1 entry");
  await expect(page.locator("#story-items .record-photo")).toBeVisible();
  await page.locator("#story-search").fill("yard");
  await expect(page.locator("#story-count")).toHaveText("0 entries");
  await page.locator("#history-clear").click();
  await expect(page.locator("#story-count")).toHaveText(total);
  await expect(page.locator("#with-photos")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator("#history-type")).toHaveValue("");
  expect(errors).toEqual([]);
});
