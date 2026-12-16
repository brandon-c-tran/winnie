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
      const { sync } = await import("/app/services.js?v=4.36");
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

test("switching in another tab retires the old profile, protects its draft and rejects a late tap", async ({
  page,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const peer = await page.context().newPage();
  peer.on("pageerror", (e) => errors.push(e.message));
  await peer.goto("/");
  await expect(peer.locator("#sync-status")).toHaveText("Up to date");
  await peer.locator('[data-act="more"]').click();
  await peer.locator('[data-new-type="medication"]').click();
  await peer
    .locator('#event-form [name="note"]')
    .fill("Brandon’s unfinished note");
  await switchTo(page, shared, "kim");
  const result = await peer.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.36");
    try {
      await sync.enqueue("create", "late-tap", {
        type: "pee",
        time: Date.now(),
        who: "us",
      });
      return "saved";
    } catch (err) {
      return err.message;
    }
  });
  expect(result).toMatch(/profile changed/i);
  const moved = peer.locator("#profile-changed");
  await expect(moved).toBeVisible();
  await peer.keyboard.press("Escape");
  await expect(moved).toBeVisible();
  for (const [width, height] of [
    [951, 669],
    [669, 951],
    [568, 320],
  ]) {
    await peer.setViewportSize({ width, height });
    const bounds = await moved.boundingBox();
    expect(width > height ? bounds.x : bounds.y).toBeGreaterThan(
      width > height ? width / 2 : height / 2,
    );
    expect(
      await moved.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
  await moved.getByRole("button", { name: "Reopen Winnie" }).click();
  await expect(moved).toBeHidden();
  await expect(peer.locator("#today-view")).toBeVisible();
  await expect(peer.locator("#unfinished-drafts")).toBeHidden();
  const session = await peer.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.36");
    await sync.refresh();
    return [
      sync.session.person,
      sync.view().events.some((e) => e.id === "late-tap"),
    ];
  });
  expect(session).toEqual(["kim", false]);
  await peer.close();
  await switchTo(page, shared, "brandon");
  await resume(page).click();
  await expect(page.locator('#event-form [name="note"]')).toHaveValue(
    "Brandon’s unfinished note",
  );
  expect(errors).toEqual([]);
});

test("switch checks the offline queue on disk even if a second tab’s update was missed", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  const peer = await page.context().newPage();
  await peer.goto("/");
  await expect(peer.locator("#sync-status")).toHaveText("Up to date");
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.36");
    if (sync.channel) sync.channel.onmessage = null;
  });
  await page.context().setOffline(true);
  await peer.locator('[data-log="pee"]').first().click();
  await expect(peer.locator("#sync-status")).toContainText("not sent");
  await page.locator("#settings").click();
  await page.locator('[data-act="reconnect"]').click();
  await expect(page.locator("#form-error")).toContainText("Finish syncing", {
    timeout: 2400,
  });
  await expect(page.locator("#dialog")).toBeVisible();
  await page.context().setOffline(false);
  await expect(peer.locator("#sync-status")).toHaveText("Up to date");
  expect(errors).toEqual([]);
});

test("an interrupted old switch releases a queued change only when its caregiver comes back", async ({
  page,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.36");
    await sync.change((data) =>
      data.queue.push({
        person: "kim",
        command: {
          protocol: 4,
          operationId: "kim-old",
          kind: "create",
          eventId: "offline-kim",
          payload: {
            type: "meal",
            time: Date.now(),
            foods: ["Turkey"],
            note: "Unsent example",
            who: "us",
            time_precision: "exact",
          },
        },
      }),
    );
    await sync.flush();
  });
  await page.reload();
  await expect(page.locator("#sync-status")).toHaveText("Switch profile");
  await expect(page.locator("#today-view")).not.toContainText("Unsent example");
  await page.locator("#sync-chip").click();
  await expect(page.locator("#sync-explanation")).toContainText(
    "switch to Kim",
  );
  await page.locator("#dialog-close").click();
  await switchTo(page, shared, "kim");
  const saved = await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.36");
    await sync.refresh();
    return sync.data.snapshot.events.filter((e) => e.id === "offline-kim");
  });
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ loggedBy: "kim", note: "Unsent example" });
  expect(errors).toEqual([]);
});
