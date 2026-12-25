import { test, expect } from "@playwright/test";
import { join, goMenu, code } from "./helpers.mjs";
import { asOf, readerFixture } from "./reader-fixture.mjs";

test.use({ timezoneId: "America/Chicago" });

async function sample(page, info, photos = false) {
  if (photos) await page.clock.setFixedTime(asOf);
  else await page.clock.install({ time: asOf });
  const errors = await join(page, code(info));
  await readerFixture(page, { photos });
  await goMenu(page, "insights");
  await page.locator("#insights-year").click();
  return errors;
}
test("keepsakes, milestones, timed walks and named foods lead back to the chosen event", async ({
  page,
}, info) => {
  const errors = await sample(page, info, true);
  const reader = page.locator("#wrapped");
  await expect(reader).toHaveAttribute("data-chapter", "album");
  await expect(reader.locator("h3")).toHaveText("3 keepsakes");
  await expect(page.locator(".year-picture[data-ready]")).toHaveCount(2);
  await expect(page.locator(".year-scene")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await expect(page.locator(".year-photo").last()).toContainText(
    "On the trail",
  );
  await page.locator('[data-year-step="-1"]').click();
  await expect(page.locator(".year-photo").last()).toContainText("At home");
  await expect(page.locator(".year-photo").last()).toHaveAccessibleName(
    /At home/,
  );
  await expect(page.locator(".year-photo").last()).toHaveAccessibleDescription(
    /Replay keepsake/,
  );
  await expect(page.locator("#annual-cover")).toHaveAccessibleName(
    /2026.*Open year card/,
  );
  await expect(reader.locator(".year-position")).toHaveText("Photo 2 of 3");
  await page.locator(".year-photo").last().click();
  await expect(page.locator("#replay-photo")).toHaveAttribute(
    "data-photo",
    "kept-1",
  );
  await page.locator("#replay-close").click();
  await page.locator("#chapter-continue").click();
  await expect(reader).toHaveAttribute("data-chapter", "milestones");
  await expect(page.locator(".year-milestone")).toContainText(
    "First ferry ride",
  );
  await page.locator('[data-year-step="1"]').click();
  await expect(page.locator(".year-milestone")).toContainText("First snow");
  await page.locator("[data-chapter-index=walks]").click();
  await expect(reader.locator(".wrap-hero")).toContainText("22 timed walks");
  await expect(page.locator(".year-walk-chart > span")).toHaveCount(12);
  await expect(reader.locator(".wrap-example")).toContainText("41m");
  await expect(page.locator("#walk-month")).toHaveValue("2026-12");
  await page.locator('[data-walk-month="2026-11"]').click();
  await expect(page.locator("#walk-month")).toHaveValue("2026-11");
  await expect(reader.locator(".wrap-month-row")).toContainText("11 walks");
  await expect(reader.locator(".wrap-example")).toHaveAttribute(
    "data-replay-day",
    /^2026-11-/,
  );
  await page.locator("#walk-month").selectOption("2026-12");
  await expect(reader.locator(".wrap-example")).toHaveAttribute(
    "data-replay-day",
    /^2026-12-/,
  );
  await page.locator("[data-chapter-index=food]").click();
  await page.locator("[data-dish]").filter({ hasText: "Duck" }).click();
  await expect(reader.locator(".wrap-caption")).toContainText("Duck");
  await reader.locator(".wrap-example").click();
  await expect(page.locator("#replay-list [aria-current=step]")).toContainText(
    "Duck",
  );
  await page.locator("#replay-close").click();
  await page.locator("[data-chapter-index=year]").click();
  await page.locator("#wrap-month").selectOption("2026-11");
  await expect(page.locator("#wrap-choice button")).toHaveAttribute(
    "data-replay-day",
    "2026-11-01",
  );
  await page.locator("#wrap-month").selectOption("2026-12");
  await expect(page.locator("#wrap-choice button")).toHaveAttribute(
    "data-replay-day",
    "2026-12-01",
  );
  await expect(page.locator("#wrap-day-counts")).toContainText("Pee 3");
  await page.locator("#wrap-day").press("End");
  await expect(page.locator("#wrap-day-counts")).toContainText("Photo 1");
  expect(errors).toEqual([]);
});

test("the reader plays only by request, pauses during inspection, and supports keyboard and swipes", async ({
  page,
}, info) => {
  const errors = await sample(page, info);
  const reader = page.locator("#wrapped"),
    play = page.locator("#annual-play");
  await expect(reader).toHaveAttribute("data-chapter", "milestones");
  const art = page.locator(".year-scene");
  await expect(art).toHaveAttribute("data-motion", "playing");
  const start = await art.evaluate((c) => c.toDataURL());
  await page.clock.fastForward(520);
  expect(await art.evaluate((c) => c.toDataURL())).not.toBe(start);
  await page.clock.fastForward(11000);
  await expect(art).toHaveAttribute("data-motion", "still");
  await expect(reader).toHaveAttribute("data-chapter", "milestones");
  await play.click();
  await expect(play).toContainText("Pause");
  await page.clock.fastForward(11000);
  await expect(reader).toHaveAttribute("data-chapter", "ritual");
  await page.locator('[data-year-step="-1"]').click();
  await expect(play).toHaveText("Play");
  await page.clock.fastForward(11000);
  await expect(reader).toHaveAttribute("data-chapter", "ritual");
  await page.keyboard.press("ArrowRight");
  await expect(reader).toHaveAttribute("data-chapter", "shift");
  const scene = page.locator(".year-scene");
  await scene.dispatchEvent("pointerdown", {
    clientX: 220,
    clientY: 115,
    pointerId: 2,
    isPrimary: true,
    button: 0,
  });
  await scene.dispatchEvent("pointerup", {
    clientX: 80,
    clientY: 116,
    pointerId: 2,
    isPrimary: true,
    button: 0,
  });
  await expect(reader).toHaveAttribute("data-chapter", "year");
  await play.click();
  await page.locator("#annual-card").click();
  await expect(play).toHaveText("Play");
  await page.locator("#dialog-close").click();
  await page.locator("[data-chapter-index=log]").click();
  await page.locator("#chapter-continue").click();
  await expect(page.locator("#year-print")).toBeVisible();
  expect(errors).toEqual([]);
});

test("each illustration fits across folds, and the year card exports the last chosen pose and sky offline", async ({
  page,
}, info) => {
  const errors = await sample(page, info, true);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.context().setOffline(true);
  const keys = await page
    .locator("[data-chapter-index]")
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.chapterIndex));
  expect(keys).toEqual([
    "album",
    "milestones",
    "ritual",
    "shift",
    "year",
    "together",
    "walks",
    "food",
    "log",
  ]);
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [669, 951],
    [951, 669],
  ]) {
    await page.setViewportSize({ width, height });
    for (const key of keys) {
      await page
        .locator(`[data-chapter-index="${key}"]`)
        .evaluate((b) => b.click());
      const layout = await page.evaluate(() => {
        const el = document.querySelector("#wrapped");
        const art = el.querySelector("canvas");
        return [
          el.scrollWidth - el.clientWidth,
          document.documentElement.scrollWidth - innerWidth,
          art.dataset.ready,
          art.dataset.motion,
          art.getContext("2d").getImageData(110, 62, 1, 1).data[3],
        ];
      });
      expect(layout, key + " " + width).toEqual([0, 0, "true", "still", 255]);
    }
  }
  await page.locator("#annual-card").click();
  const save = page.locator("#save-year-card");
  await expect(save).toHaveAttribute("href", /^data:image\/png/);
  const sunset = await save.getAttribute("href");
  await page.getByRole("button", { name: "Aurora" }).click();
  await expect(save).toHaveAttribute("href", /^data:image\/png/);
  const aurora = await save.getAttribute("href");
  expect(aurora !== sunset).toBe(true);
  await page.getByRole("button", { name: "Asleep" }).click();
  await expect(save).toHaveAttribute("href", /^data:image\/png/);
  expect((await save.getAttribute("href")) !== aurora).toBe(true);
  await expect(page.locator("#year-print img")).toHaveJSProperty(
    "naturalHeight",
    1350,
  );
  expect(errors).toEqual([]);
});
