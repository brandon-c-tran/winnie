import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

async function roomTap(page, name) {
  const point = await page.evaluate(async (name) => {
    const { room } = await import("/app/services.js?v=4.40");
    const box = room.layout[name],
      scale =
        document.querySelector("#room").getBoundingClientRect().height / 112;
    return { x: (box.x + box.w / 2) * scale, y: (box.y + box.h / 2) * scale };
  }, name);
  await page.locator("#room").click({ position: point });
}

test("room controls reach the visible objects at phone sizes", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await join(page, code(info));
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 810 });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
        ),
    );
    expect(
      await page.evaluate(async () => {
        const { room } = await import("/app/services.js?v=4.40");
        const { bowl, door, crate, frame, ribbon } = room.layout;
        return (
          bowl.x + bowl.w < room.dog.x &&
          door.x + door.w < crate.x &&
          frame.x + frame.w < door.x &&
          ribbon.y + ribbon.h < room.dog.y - 54
        );
      }),
    ).toBe(true);
    await roomTap(page, "bowl");
    await expect(page.locator("#dialog-title")).toContainText(/meal/i);
    await page.locator("#dialog-close").click();
  }
  await page.getByRole("button", { name: "Explore Winnie's room" }).click();
  await page.getByRole("button", { name: "Change outfit" }).click();
  await expect(page.locator(".closet-outfit")).toHaveCount(3);
  await page.locator("#dialog-close").click();
  await roomTap(page, "cal");
  await expect(page.locator("#plans-view")).toBeVisible();
  expect(errors).toEqual([]);
});

test("overdue timers do not hide a newer timer or finish on a room tap, even offline", async ({
  page,
  context,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await join(page, code(info));
  const stamp = await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    const { dateTime } = await import("/app/format.js?v=4.40");
    const time = Date.now() - 48 * 3600000;
    await sync.enqueue("create", "forgotten-walk", {
      type: "walk",
      time,
      end_time: null,
    });
    await sync.enqueue("create", "live-nap", {
      type: "nap",
      time: Date.now() - 1800000,
      end_time: null,
    });
    return dateTime(time + 900000);
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const status = page.locator("#room-status");
  await expect(status).toContainText("Unfinished walk");
  await expect(status).toContainText("Nap timer running");
  await expect(page.locator("#room")).toHaveAccessibleName(/Sleep timer/);
  await roomTap(page, "door");
  await expect(page.locator("#timer-form [name=end_time]")).toHaveValue("");
  await page.locator("#dialog-close").click();
  await page.locator('[data-act="more"]').click();
  await page.getByRole("button", { name: "Correct walk time" }).click();
  await expect(page.locator("#timer-form")).toBeVisible();
  await context.setOffline(true);
  await page.locator("#timer-form [name=end_time]").fill(stamp);
  await page.locator("#timer-form [type=submit]").click();
  await expect(status).not.toContainText("Unfinished walk");
  await expect(page.locator("#sync-status")).toContainText("1 not sent");
  await context.setOffline(false);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await page.reload();
  await expect(status).toContainText("Nap timer running");
  expect(
    await page.evaluate(async () => {
      const { facts } = await import("/app/services.js?v=4.40");
      const { dateTime } = await import("/app/format.js?v=4.40");
      return dateTime(facts().find((e) => e.id === "forgotten-walk").end_time);
    }),
  ).toBe(stamp);
  await page.getByRole("button", { name: "End nap" }).click();
  await expect(status).not.toContainText("timer running");
  expect(errors).toEqual([]);
});

test("Today's log follows SF midnight, preserves a picked day and jumps back", async ({
  page,
}, info) => {
  const before = new Date("2026-04-30T23:50:00-07:00");
  await page.clock.setFixedTime(before);
  await join(page, code(info));
  await page.locator('[data-log="pee"]').first().click();
  await expect(page.locator("#timeline")).toContainText("Pee");
  await page.clock.setFixedTime(new Date("2026-05-01T00:02:00-07:00"));
  await page.locator("#today-tab").click();
  await expect(page.locator("#day-picker")).toHaveValue("2026-05-01");
  await expect(page.locator("#timeline .entry")).toHaveCount(0);
  await page.locator("#day-prev").click();
  await expect(page.locator("#timeline")).toContainText("Pee");
  await page.locator("#today-tab").click();
  await expect(page.locator("#day-picker")).toHaveValue("2026-04-30");
  await page.locator("#day-jump").click();
  await expect(page.locator("#day-title")).toBeFocused();
  await expect(page.locator("#day-picker")).toHaveValue("2026-05-01");
  await page.locator("#day-prev").click();
  await page.locator("#day-reset").click();
  await expect(page.locator("#day-next")).toBeDisabled();
});

test.describe("travel across midnight", () => {
  test.use({ timezoneId: "America/New_York" });
  test("the room clock follows local midnight and keeps San Francisco in sight", async ({
    page,
  }, info) => {
    await page.clock.setFixedTime(new Date("2026-12-31T23:55:00-08:00"));
    await join(page, code(info));
    await expect(page.locator("#hud-time")).toContainText(/2:55\s*AM ET/i);
    await expect(page.locator("#hud-time")).toContainText(/11:55\s*PM PT/i);
    await expect(page.locator("#day-picker")).toHaveValue("2027-01-01");
    for (const width of [350, 375, 390]) {
      await page.setViewportSize({ width, height: 812 });
      await expect(page.locator("#hud-time")).toBeVisible();
      expect(await page.locator(".hud").evaluate(
        (el) => el.scrollWidth <= el.clientWidth,
      )).toBe(true);
    }
  });
});

test("the automatic photo prompt can undo just its own log after tagging", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const errors = await join(page, code(info));
  const before = await page.locator("#timeline .entry").count();
  await page.locator('[data-log="poop"]').first().click();
  await expect(page.locator(".quick-saved")).toContainText("Poop logged");
  await page.locator('#dialog [data-quality="firm"]').click();
  await expect(page.locator('#dialog [data-quality="firm"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Undo log" }).click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  await expect(page.locator("#timeline .entry")).toHaveCount(before);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  expect(errors).toEqual([]);
});

test("a log during the return from a walk cannot leave Winnie invisible", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  const state = await page.evaluate(async () => {
    const { room } = await import("/app/services.js?v=4.40");
    room.set({ walk: true }, { instant: true });
    room.set({ walk: false });
    room.react("pee");
    return {
      hidden: room.dog.hidden,
      alpha: room.dog.alpha,
      bed: room.dog.bed,
    };
  });
  expect(state).toEqual({ hidden: false, alpha: 1, bed: false });
  expect(errors).toEqual([]);
});

test("Earlier keeps the time shown, and note edits retain seconds and the recorded zone", async ({
  page,
}, info) => {
  const now = Date.now() - 600000;
  await page.clock.setFixedTime(new Date(now));
  await join(page, code(info));
  await page.locator('[data-act="earlier"]').click();
  await page.locator('[data-early-ago="5"]').click();
  await page.clock.setFixedTime(new Date(now + 240000));
  await page.locator("[data-early-save]").click();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const time = await page.evaluate(async () => {
    const { sync, facts } = await import("/app/services.js?v=4.40");
    const first = facts().find((e) => e.type === "pee" && e.id !== "demo-pee");
    await sync.enqueue("create", "away", {
      type: "meal",
      time: Date.now() - 12345,
      timezone: "America/New_York",
    });
    return first.time;
  });
  expect(time).toBe(now - 300000);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await page.locator(".status-entry").click();
  await page.locator('[data-edit="away"]').click();
  await page.locator("#event-form [name=note]").fill("Same meal");
  await page.locator("#event-form [type=submit]").click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const entry = await page.evaluate(async () =>
    (await import("/app/services.js?v=4.40"))
      .facts()
      .find((e) => e.id === "away"),
  );
  expect(entry).toMatchObject({
    time: now + 240000 - 12345,
    timezone: "America/New_York",
    note: "Same meal",
  });
});
