import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

async function start(page, text) {
  await page.locator('[data-act="more"]').click();
  await page.locator('[data-new-type="medication"]').click();
  await page.locator('#event-form [name="note"]').fill(text);
  await page.locator("#dialog-close").click();
  await expect(page.locator("#dialog")).toBeHidden();
  await expect(page.locator("#unfinished-drafts")).toBeVisible();
}
async function switchTo(page, shared, person) {
  await page.locator("#settings").click();
  await page.locator('[data-act="reconnect"]').click();
  await expect(page.locator("#connect")).toBeVisible();
  await page.locator("#shared-code").fill(shared);
  await page.locator(`.radio-person:has(input[value="${person}"])`).click();
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
}
const resume = (page) =>
  page.locator("#unfinished-drafts .text-button").first();
test("switching caregivers on one phone keeps each person's unfinished notes separate", async ({
  page,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  await start(page, "From Brandon, still writing");
  await switchTo(page, shared, "kim");
  await page.reload();
  await expect(page.locator("#today-view")).toBeVisible();
  await expect(page.locator("#unfinished-drafts")).toBeHidden();
  await start(page, "From Kim, still writing");
  await switchTo(page, shared, "brandon");
  await resume(page).click();
  await expect(page.locator('#event-form [name="note"]')).toHaveValue(
    "From Brandon, still writing",
  );
  await page.locator("#dialog-close").click();
  await switchTo(page, shared, "kim");
  await resume(page).click();
  await expect(page.locator('#event-form [name="note"]')).toHaveValue(
    "From Kim, still writing",
  );
  expect(errors).toEqual([]);
});

test("resuming an unfinished entry restores live status and a partner's most recent log", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const other = await browser.newContext(info.project.use);
  try {
    const kim = await other.newPage();
    await join(kim, shared, "kim");
    await start(page, "Finish after breakfast");
    await kim.locator('[data-act="more"]').click();
    await kim.locator('[data-new-type="medication"]').click();
    await kim.locator('#event-form [name="note"]').fill("Example record");
    await kim.locator('#event-form [type="submit"]').click();
    await expect(kim.locator("#dialog")).toBeHidden();
    await expect(kim.locator("#sync-status")).toHaveText("Up to date");
    await page.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.35");
      await sync.refresh();
    });
    await resume(page).click();
    await expect(page.locator(".med-history summary")).toBeVisible();
    await page.locator(".med-history summary").click();
    await expect(page.locator(".med-history")).toContainText("Logged by Kim");
    await expect(page.locator('#event-form [name="note"]')).toHaveValue(
      "Finish after breakfast",
    );
    await page.context().setOffline(true);
    await expect(page.locator('.med-history [role="status"]')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});
