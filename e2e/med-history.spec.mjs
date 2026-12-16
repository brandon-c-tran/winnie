import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";
const now = new Date("2026-12-11T18:30:00-08:00");
async function add(page, rows) {
  await page.evaluate(async (rows) => {
    const { sync } = await import("/app/services.js?v=4.38");
    for (const [type, minutes, note = ""] of rows) {
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time: Date.now() - minutes * 60000,
        note,
        who: "us",
        time_precision: "exact",
        ...(type === "meal" ? { foods: ["Chicken"] } : {}),
      });
    }
  }, rows);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
}
const update = (page) =>
  page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.38");
    await sync.refresh();
  });
const meds = (page) =>
  page.evaluate(async () => {
    const { facts } = await import("/app/services.js?v=4.38");
    return facts()
      .filter((e) => e.type === "medication")
      .map((e) => [e.id, e.revision]);
  });
test("the expandable meal history can show a real medication entry and return without logging one", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(now);
  const errors = await join(page, code(info));
  await add(
    page,
    [0, 1, 2].flatMap((i) => [
      ["meal", 655 + i * 1440],
      ["medication", 654 + i * 1440, "Sample <note>"],
    ]),
  );
  const before = await meds(page);
  await page.locator('#log-row [data-log="meal"]').click();
  await page.locator("#custom-food input").fill("Chicken and rice");
  await page.locator("#meal-history summary").click();
  const records = page.locator("[data-history-med]");
  await expect(records).toHaveCount(2);
  await expect(records.first()).toContainText("Logged by Brandon");
  await expect(records.first()).toContainText("Sample <note>");
  await records.first().click();
  await expect(page.locator("#dialog-title")).toHaveText("Medication");
  await page.getByRole("button", { name: "Back to meal" }).click();
  await expect(page.locator("#custom-food input")).toHaveValue(
    "Chicken and rice",
  );
  await expect(records.first()).toBeVisible();
  await page.locator('[data-food="Chicken"]').click();
  await expect(page.locator("#dialog")).toBeHidden();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  expect(await meds(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test("medication checks respect a second caregiver arriving, a changed record and an explicit separate save", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  await page.clock.setFixedTime(now);
  const errors = await join(page, shared);
  const other = await browser.newContext(info.project.use);
  try {
    const kim = await other.newPage();
    await kim.clock.setFixedTime(now);
    await join(kim, shared, "kim");
    await page.locator('[data-act="more"]').click();
    await page.locator('[data-new-type="medication"]').click();
    await expect(page.locator(".med-history")).toBeHidden();
    await page.locator('#event-form [name="note"]').fill("A separate log");
    await add(kim, [["medication", 3]]);
    await update(page);
    await page.locator(".med-history summary").click();
    await expect(page.locator(".med-history")).toContainText("Logged by Kim");
    await page.locator('#event-form [type="submit"]').click();
    const confirm = page.locator("#med-separate");
    await expect(confirm).toBeVisible();
    await expect(page.locator(".med-matches")).toContainText("6:27 PM");
    const before = await meds(page);
    await kim.evaluate(async () => {
      const { sync, facts } = await import("/app/services.js?v=4.38");
      const log = facts().find((e) => e.type === "medication");
      await sync.enqueue(
        "edit",
        log.id,
        { note: "Updated sample" },
        log.revision,
      );
    });
    await expect(kim.locator("#sync-status")).toHaveText("Up to date");
    await update(page);
    await confirm.click();
    await expect(page.locator(".med-matches")).toContainText("Updated sample");
    await expect(page.locator('#event-form [name="note"]')).toHaveValue(
      "A separate log",
    );
    expect(await meds(page)).toHaveLength(before.length);
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(confirm).toBeHidden();
    await page.locator('#event-form [type="submit"]').click();
    await confirm.click();
    await expect(page.locator("#dialog")).toBeHidden();
    await expect(page.locator("#sync-status")).toHaveText("Up to date");
    expect(await meds(page)).toHaveLength(2);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});
