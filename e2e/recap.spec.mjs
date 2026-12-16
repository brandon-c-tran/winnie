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

test("a partner greeting leaves room for Winnie and follows an immediate correction or Undo", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared, "kim");
  const other = await browser.newContext(info.project.use);
  try {
    const b = await other.newPage();
    await join(b, shared);
    const id = await record(b, "meal", 7);
    await pull(page);
    const box = page.locator("#partner-box");
    await expect(box).toContainText("Beef");
    const change = async (kind) => {
      await b.evaluate(
        async ({ kind, id }) => {
          const { sync } = await import("/app/services.js?v=4.35");
          await sync.enqueue(
            kind,
            id,
            kind === "edit"
              ? { foods: ["Rice and chicken with vegetables"] }
              : {},
          );
        },
        { kind, id },
      );
      await expect(b.locator("#sync-status")).toHaveText("Up to date");
      await pull(page);
    };
    await change("edit");
    await expect(box).toContainText("Rice and chicken");
    for (const [width, height] of [
      [390, 844],
      [951, 669],
      [669, 951],
      [568, 320],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          box.evaluate((el) => {
            const frame = document
              .querySelector("#room")
              .getBoundingClientRect();
            const rect = el.getBoundingClientRect();
            return (
              rect.bottom < frame.top + frame.height * 0.5 &&
              rect.top >= frame.top &&
              rect.left >= frame.left &&
              rect.right <= frame.right &&
              rect.height >= 44
            );
          }),
        )
        .toBe(true);
    }
    await change("delete");
    await expect(box).toBeHidden();
    await expect(page.locator("#partner-catchup")).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test("the open handoff follows Kim’s corrections and removal without leaving her recap", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const other = await browser.newContext({ ...info.project.use });
  try {
    const kim = await other.newPage();
    const peer = await join(kim, shared, "kim");
    const id = await record(kim, "meal", 6);
    await pull(page);
    await page.locator("#partner-catchup").click();
    await page.locator("#recap-list button").first().click();
    const body = page.locator(".entry-detail");
    await expect(body).toContainText("Beef");
    const update = async (kind, payload = {}) => {
      await kim.evaluate(
        async ([id, kind, payload]) => {
          const { sync } = await import("/app/services.js?v=4.35");
          await sync.enqueue(kind, id, payload);
        },
        [id, kind, payload],
      );
      await expect(kim.locator("#sync-status")).toHaveText("Up to date");
      await pull(page);
    };
    await body.locator("[data-edit]").focus();
    await update("edit", { foods: ["Chicken"], note: "Finished it all" });
    await expect(body).toContainText("Finished it all", { timeout: 2200 });
    await expect(body).toContainText("Chicken");
    await expect(body).not.toContainText("Beef");
    await expect(body.locator("[data-edit]")).toBeFocused();
    await expect(body.getByRole("status")).toContainText(
      "Food and note updated",
    );
    await update("delete");
    await expect(page.locator("#dialog-title")).toHaveText("Entry removed");
    await expect(
      body.locator("[data-delete], [data-edit], [data-reaction-picker]"),
    ).toHaveCount(0);
    await update("restore");
    await expect(body).toContainText("Finished it all");
    await expect(body.locator("[data-restore]")).toHaveCount(0);
    await update("delete");
    await page.locator(".entry-return").click();
    await expect(page.locator("#recap-list")).toContainText("No entries left");
    expect(peer).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});
