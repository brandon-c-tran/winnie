import { test, expect } from "@playwright/test";
import { code, join, goMenu } from "./helpers.mjs";

const book = { width: 951, height: 669 };
const tall = { width: 669, height: 951 };
const side = { width: 812, height: 375 };
const phone = { width: 390, height: 844 };

test("Wrapped switches calendar editions without mixing years or moving This week", async ({
  page,
}, info) => {
  const errors = await join(page, code(info, "-large"));
  const week = await page.locator("#weekly-chart").innerText();
  const previous = await page.evaluate(async () => {
    const { sync } = await import(
      document.querySelector('link[href*="/app/services.js"]').href
    );
    const year = new Date().getFullYear() - 1;
    await sync.enqueue("create", crypto.randomUUID(), {
      type: "meal",
      time: Date.parse(year + "-01-10T07:15:00-08:00"),
      who: "us",
    });
    return String(year);
  });
  await goMenu(page, "insights");
  await page.locator("#wrap-year").selectOption(previous);
  await page.locator("#wrapped .wrap-example").first().click();
  await expect(page.locator("#replay-date")).toContainText(previous);
  await page.locator("#replay-close").click();
  await page.locator("#today-tab").click();
  expect(await page.locator("#weekly-chart").innerText()).toBe(week);
  expect(errors).toEqual([]);
});

test("Wrapped links evidence to the same entry through a rotation, without logging", async ({
  page,
}, info) => {
  await page.setViewportSize(book);
  const errors = await join(page, code(info, "-large"));
  const snapshot = () =>
    page.evaluate(async () => {
      const { sync } = await import(
        document.querySelector('link[href*="/app/services.js"]').href
      );
      return sync.view().events.map((e) => [e.id, e.revision, e.end_time]);
    });
  const before = await snapshot();
  await page.locator("#year-link").click();
  await expect(page.locator("#wrapped")).toHaveAttribute(
    "data-chapter",
    "ritual",
  );
  await page.locator(".wrap-example").click();
  await expect(page.locator("#day-replay")).toBeVisible();
  const selected = page.locator('#replay-list [aria-current="step"]');
  const name = await selected.locator("b").innerText();
  const current = await selected.getAttribute("data-frame");
  const date = await page.locator("#replay-date").innerText();
  for (const size of [book, tall, side, phone]) {
    await page.setViewportSize(size);
    await expect(selected).toHaveAttribute("data-frame", current);
    await expect(page.locator("#replay-date")).toHaveText(date);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const a = document.querySelector(".film").getBoundingClientRect();
          const b = document.querySelector(".reel").getBoundingClientRect();
          const canvas = document
            .querySelector("#replay-room")
            .getBoundingClientRect();
          return (
            (innerWidth > innerHeight
              ? Math.abs(a.right - innerWidth / 2) < 1 && b.left === a.right
              : Math.abs(a.bottom - innerHeight / 2) < 1 &&
                b.top === a.bottom) &&
            canvas.height > 40 &&
            canvas.bottom <=
              document.querySelector(".playback").getBoundingClientRect().top +
                1
          );
        }),
      )
      .toBe(true);
  }
  await page.locator("#replay-source").click();
  await expect(page.locator("#dialog-title")).toHaveText(name);
  await page.locator("#dialog-close").click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  await page.locator("#play-pause").click();
  await expect(page.locator("#play-pause")).toHaveAccessibleName(
    "Pause replay",
  );
  await page.locator("#forward").click();
  await expect(page.locator("#play-pause")).toHaveAccessibleName("Play replay");
  await page.locator("#replay-prev").click();
  await expect(page.locator("#replay-date")).not.toHaveText(date);
  await page.locator("#replay-next").click();
  await expect(page.locator("#replay-date")).toHaveText(date);
  await page.locator("#replay-close").click();
  await expect(page.locator("#day-replay")).toBeHidden();
  expect(await snapshot()).toEqual(before);
  expect(errors).toEqual([]);
});

test("Wrapped can compare activities, explore the year, replay and return to the day picker", async ({
  page,
}, info) => {
  const errors = await join(page, code(info, "-large"));
  await page.locator('[data-week-type="pee"]').click();
  await expect(page.locator("#weekly-chart")).toContainText("pee");
  await page
    .locator(".week-dots button[data-event]:not([data-event=''])")
    .first()
    .click();
  await expect(page.locator("#replay-position strong")).toHaveText("Pee");
  await page.locator("#replay-close").click();
  await page.locator("#year-link").click();
  await page.locator("#wrap-next").click();
  await expect(page.locator("#wrapped")).toHaveAttribute(
    "data-chapter",
    "shift",
  );
  await page.locator('[data-trend="poop"]').click();
  await expect(page.locator("#wrapped .wrap-hero")).toContainText("poop");
  await page.locator("#wrap-story summary").click();
  await page.locator("#wrap-story details button").first().click();
  await expect(page.locator("#replay-position strong")).toHaveText("Poop");
  await page.locator("#replay-close").click();
  await page.locator("#wrap-next").click();
  const year = await page.locator("#wrap-year").inputValue();
  const today = await page.locator("#day-picker").inputValue();
  const end = today.startsWith(year) ? today : year + "-12-31";
  await expect(page.locator(".wrap-calendar i")).toHaveCount(
    1 + (Date.parse(end) - Date.parse(year + "-01-01")) / 86400000,
  );
  await page.locator("#wrap-day").fill("0");
  const earliest = await page
    .locator("#wrap-choice button")
    .getAttribute("data-replay-day");
  await page.locator("#wrap-choice button").click();
  await expect(page.locator("#replay-date")).toContainText(year);
  await page.locator("#replay-close").click();
  await goMenu(page, "insights");
  await expect(page.locator("#story-frame .picked")).toBeVisible();
  await expect(page.locator("#wrap-choice button")).toHaveAttribute(
    "data-replay-day",
    earliest,
  );
  await page.locator("#today-tab").click();
  await page.locator("#day-jump").click();
  const day = page.locator("[data-week-date]").nth(3);
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#day-picker")).toHaveValue(
    await day.getAttribute("data-week-date"),
  );
  await page.locator("#replay-selected").click();
  await expect(page.locator("#replay-list button")).toHaveCount(
    await page.locator("#timeline .feed-entry").count(),
  );
  expect(errors).toEqual([]);
});

test("All six actions stay reachable when rotating the folded and open Duo", async ({
  page,
}, info) => {
  const errors = await join(page, code(info, "-large"));
  await page.emulateMedia({ colorScheme: "dark" });
  for (const size of [side, { width: 740, height: 320 }, tall, book, phone]) {
    await page.setViewportSize(size);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const controls = [
            ...document.querySelectorAll(
              "#care-actions button, #log-row button",
            ),
          ];
          const nav = document.querySelector("#tabbar").getBoundingClientRect();
          const end = nav.width === innerWidth ? nav.top : innerHeight;
          const room = document.querySelector("#room").getBoundingClientRect();
          return (
            controls.length === 6 &&
            controls.every((button) => {
              const r = button.getBoundingClientRect();
              return (
                r.bottom <= end + 1 &&
                r.top >= 0 &&
                r.height >= 44 &&
                (innerWidth > innerHeight
                  ? innerHeight > 519
                    ? r.right < innerWidth / 2
                    : r.left > innerWidth / 2
                  : true)
              );
            }) &&
            room.bottom <= end &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
      )
      .toBe(true);
  }
  expect(errors).toEqual([]);
});
