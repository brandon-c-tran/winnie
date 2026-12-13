import { test, expect } from "@playwright/test";
import { code, join, goTimeline } from "./helpers.mjs";
const pull = (p) =>
  p.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.35");
    await sync.refresh();
  });
async function record(p, type, ago = 0) {
  const id = await p.evaluate(
    async ({ type, ago }) => {
      const { sync } = await import("/app/services.js?v=4.35");
      const id = crypto.randomUUID();
      await sync.enqueue("create", id, {
        type,
        time: Date.now() - ago * 60000,
        time_precision: "exact",
        who: "us",
        retroactive: !!ago,
        ...(type === "meal" ? { foods: ["Beef"] } : {}),
      });
      return id;
    },
    { type, ago },
  );
  await expect(p.locator("#sync-status")).toHaveText("Up to date");
  return id;
}
test("partner recap survives background sync and reload, links to sources and preserves arrivals during review", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const other = await browser.newContext({ ...info.project.use });
  try {
    const kim = await other.newPage();
    const peerErrors = await join(kim, shared, "kim");
    await expect(page.locator("#partner-catchup")).toBeHidden();
    await goTimeline(page);
    await record(kim, "pee", 45);
    await record(kim, "meal", 6);
    await pull(page);
    await page.reload();
    const card = page.locator("#partner-catchup");
    await expect(card).toContainText("From Kim");
    await expect(card).toContainText("2 new");
    await expect(card).toContainText("Beef");
    await card.click();
    await expect(page.locator("#recap-list button")).toHaveCount(2);
    await expect(page.locator("#recap-list button").first()).toContainText(
      "Beef",
    );
    await page.locator("#recap-list button").first().click();
    await expect(page.locator("#dialog-title")).toHaveText("Meal");
    const poop = await record(kim, "poop", 35);
    await pull(page);
    await page.locator(".entry-return").click();
    await expect(page.locator("#recap-new")).toHaveText("Show 1 new entry");
    await expect(page.locator("#recap-list button")).toHaveCount(2);
    await page.locator("#dialog-close").click();
    await expect(card).toContainText("1 new");
    await expect(card).toContainText("Poop");
    await card.click();
    await expect(page.locator("#recap-list button")).toHaveCount(3);
    await expect(page.locator("#recap-list .recap-count")).toHaveCount(1);
    await kim.evaluate(async (id) => {
      const { sync } = await import("/app/services.js?v=4.35");
      await sync.enqueue("delete", id);
    }, poop);
    await expect(kim.locator("#sync-status")).toHaveText("Up to date");
    await pull(page);
    await expect(page.locator("#recap-list button")).toHaveCount(2);
    await page.locator("#dialog-close").click();
    await page.reload();
    await expect(page.locator("#today-view")).toBeVisible();
    await expect(card).toBeHidden();
    await page.locator("#partner-history").click();
    await expect(page.locator("#recap-list button")).toHaveCount(2);
    await expect(page.locator("#recap-list .recap-count")).toHaveCount(0);
    await expect(kim.locator("#partner-catchup")).toBeHidden();
    expect(errors).toEqual([]);
    expect(peerErrors).toEqual([]);
  } finally {
    await other.close();
  }
});
test("reading an update works offline and a later log stays new across a device rotation", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared, "kim");
  const other = await browser.newContext({ ...info.project.use });
  try {
    const b = await other.newPage();
    await join(b, shared, "brandon");
    await record(b, "pee");
    await pull(page);
    await page.context().setOffline(true);
    await page.locator("#partner-catchup").click();
    await expect(page.locator("#dialog-title")).toHaveText("From Brandon");
    await page.locator("#dialog-close").click();
    await expect(page.locator("#partner-catchup")).toBeHidden();
    await record(b, "meal", 2);
    await page.context().setOffline(false);
    await pull(page);
    await expect(page.locator("#partner-catchup")).toContainText("1 new");
    await page.locator("#partner-catchup").click();
    for (const [width, height] of [
      [320, 620],
      [951, 669],
      [669, 951],
      [812, 375],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator("#recap-list button")).toHaveCount(2);
      expect(
        await page
          .locator("#dialog")
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await page.locator("#dialog-close").click();
    await expect(page.locator("#partner-catchup")).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});
