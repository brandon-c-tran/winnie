import { test, expect } from "@playwright/test";
import { code, join, goMemories, goMenu } from "./helpers.mjs";

// iPhone Duo. Folded it is a phone, which every other spec covers. Open like a book
// Safari reports about 951x669; open and turned upright, about 669x951.
const BOOK = { width: 951, height: 669 };
const UPRIGHT = { width: 669, height: 951 };

const box = (page, selector) =>
  page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });

// Visible controls, text and pictures that sit across the middle of the screen. Each box is
// cut down to what its clipping ancestors let through: the map draws its canvas wider than
// the map and clips it, and only the part a person can see counts. A left page that clips
// must not hide overflow either, so pages that scroll sideways are reported as well.
const acrossFold = (page) =>
  page.evaluate(() => {
    const fold = document.documentElement.clientWidth / 2;
    const found = [];
    for (const el of document.querySelectorAll(
      "#experience :is(button, a, input, select, canvas, img, svg, h1, h2, h3, p, li, summary, label), #tabbar, #toast:not([hidden])",
    )) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      let { left, right } = r;
      if (getComputedStyle(el).position !== "fixed")
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const style = getComputedStyle(a);
          if (style.overflowX !== "visible") {
            const box = a.getBoundingClientRect();
            left = Math.max(left, box.left);
            right = Math.min(right, box.right);
          }
          if (style.position === "fixed") break;
        }
      if (left < fold - 1 && right > fold + 1)
        found.push(
          `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${[...el.classList].join(".")} [${Math.round(left)}..${Math.round(right)}]`,
        );
    }
    for (const el of document.querySelectorAll(".page-a"))
      if (el.scrollWidth > el.clientWidth + 1)
        found.push(`${el.className} scrolls sideways by ${el.scrollWidth - el.clientWidth}`);
    return {
      sideways:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      found: found.slice(0, 8),
    };
  });

test.describe("iPhone Duo open as a book", () => {
  test.use({ viewport: BOOK });

  test("Today keeps the room and log buttons on the left page while the day scrolls on the right", async ({
    page,
  }, info) => {
    await join(page, code(info, "-large"));
    const fold = BOOK.width / 2;
    const rail = await box(page, "#tabbar");
    expect(rail.left).toBe(0);
    expect(rail.right).toBeLessThan(90);
    expect(rail.bottom - rail.top).toBeCloseTo(BOOK.height, 0);
    expect((await box(page, ".today-console")).right).toBeCloseTo(fold, 0);
    expect((await box(page, ".today-record")).left).toBeCloseTo(fold, 0);
    const tiles = await box(page, "#care-actions");
    expect(tiles.bottom).toBeLessThan(BOOK.height);
    // The right page may have no entries yet today. Scroll to the actual
    // bottom and verify that only this page moves.
    const log = await box(page, "#day-title");
    const distance = await page.evaluate(() => {
      const bottom = document.documentElement.scrollHeight - innerHeight;
      window.scrollTo(0, bottom);
      return bottom;
    });
    expect(distance).toBeGreaterThan(200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(distance);
    expect((await box(page, "#day-title")).top).toBeCloseTo(log.top - distance, 0);
    expect((await box(page, "#care-actions")).top).toBeCloseTo(tiles.top, 0);
    expect((await box(page, "#room")).top).toBeGreaterThanOrEqual(0);
  });

  test("a sheet opens on the page beside the one that was touched", async ({
    page,
  }, info) => {
    await join(page, code(info));
    const fold = BOOK.width / 2;
    await page.locator('#log-row [data-log="meal"]').click();
    await expect(page.locator("#dialog")).toHaveAttribute("open", "");
    await expect(page.locator("#dialog")).toHaveAttribute("data-side", "right");
    await expect
      .poll(async () => (await box(page, "#dialog")).left)
      .toBeGreaterThanOrEqual(fold - 1);
    await page.locator("#dialog-close").click();
    await expect(page.locator("#dialog")).not.toHaveAttribute("open", "");
    await page.locator("#routine-care .routine-done").first().click();
    await expect(page.locator("#dialog")).toHaveAttribute("open", "");
    await expect(page.locator("#dialog")).toHaveAttribute("data-side", "left");
    // The sheet slides in from the left, so wait for it to settle beside the rail.
    const rail = (await box(page, "#tabbar")).right;
    await expect
      .poll(async () => (await box(page, "#dialog")).left)
      .toBeGreaterThanOrEqual(rail - 1);
    expect((await box(page, "#dialog")).right).toBeLessThanOrEqual(fold + 1);
  });

  test("no view puts anything across the fold or scrolls sideways", async ({
    page,
  }, info) => {
    await join(page, code(info, "-large"));
    const clear = { sideways: 0, found: [] };
    expect(await acrossFold(page), "Today").toEqual(clear);
    await page.locator('#care-actions [data-log="pee"]').click();
    await expect(page.locator("#toast")).toBeVisible();
    expect(await acrossFold(page), "toast after a log").toEqual(clear);
    for (const [open, label] of [
      ["plans", "Plans"],
      ["#logbook-tab", "Logbook"],
      ['[data-filter="memories"]', "Timeline"],
      ["#places-home", "Photos"],
      ['[data-filter="places"]', "Places"],
      ['[data-story="care"]', "Care log"],
      ["insights", "Insights"],
      ['[data-insights-view="lifetime"]', "Insights over time"],
      ['[data-insights-view="compare"]', "Insights compare"],
    ]) {
      if (["plans", "insights"].includes(open)) await goMenu(page, open);
      else await page.locator(open).click();
      // Check Places with its map drawn, not in the moment before the atlas loads.
      if (label === "Places")
        await expect(page.locator("#travel-map")).toHaveAttribute(
          "data-ready",
          "true",
        );
      expect(await acrossFold(page), label).toEqual(clear);
    }
  });

  test("Story keeps search on the left page and lists the ages beside the timeline", async ({
    page,
  }, info) => {
    await join(page, code(info));
    const fold = BOOK.width / 2;
    await goMemories(page);
    await expect(page.locator("#life-jump")).toBeHidden();
    await page
      .locator("#timeline-index")
      .getByRole("button", { name: "2 months old" })
      .click();
    await expect(page.locator("#life-day-2025-10-04")).toBeFocused();
    await page.locator('[data-story="care"]').click();
    await expect(page.locator("#timeline-index")).toBeHidden();
    expect((await box(page, "#story-search")).right).toBeLessThan(fold);
    expect((await box(page, "#story-items")).left).toBeGreaterThan(fold);
    await page.locator("#story-search").fill("breakfast");
    await expect(page.locator("#story-count")).toHaveText("1 entry");
    await page.locator('[data-filter="places"]').click();
    await expect(page.locator("#travel-map")).toBeVisible();
    const map = await box(page, ".travel-map-block");
    expect(map.right).toBeLessThan(fold);
    expect(map.bottom).toBeLessThanOrEqual(BOOK.height);
    await page.evaluate(() => window.scrollTo(0, 300));
    expect((await box(page, ".travel-map-block")).top).toBeCloseTo(map.top, 0);
  });
});

test.describe("iPhone Duo open and upright", () => {
  test.use({ viewport: UPRIGHT });

  test("one column fills the screen with the tab bar along the bottom", async ({
    page,
  }, info) => {
    await join(page, code(info));
    const bar = await box(page, "#tabbar");
    expect(bar.left).toBe(0);
    expect(bar.right).toBeCloseTo(UPRIGHT.width, 0);
    expect(bar.bottom).toBeCloseTo(UPRIGHT.height, 0);
    // The room is first sized while Today is hidden; wait for its deferred resize.
    await expect
      .poll(async () => {
        const room = await box(page, "#room");
        return room.right - room.left;
      })
      .toBeGreaterThan(UPRIGHT.width - 8);
    await expect(page.locator("#timeline-index")).toBeHidden();
    for (const tab of ["plans", "#logbook-tab", "insights", "#today-tab"]) {
      if (["plans", "insights"].includes(tab)) await goMenu(page, tab);
    else await page.locator(tab).click();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
        tab,
      ).toBe(0);
    }
    await page.locator('[data-act="more"]').click();
    await expect(page.locator("#dialog")).toHaveAttribute("open", "");
    const sheet = await box(page, "#dialog");
    expect(sheet.left).toBe(0);
    expect(sheet.right).toBeCloseTo(UPRIGHT.width, 0);
  });
});

test("folded, the phone layout keeps the bottom tab bar and the age menu", async ({
  page,
}, info) => {
  await join(page, code(info));
  const width = page.viewportSize().width;
  const bar = await box(page, "#tabbar");
  expect(bar.right - bar.left).toBeCloseTo(width, 0);
  expect(bar.top).toBeGreaterThan(400);
  await goMemories(page);
  await expect(page.locator("#life-jump")).toBeVisible();
  await expect(page.locator("#timeline-index")).toBeHidden();
});

test("all six actions and the last food fit in intermediate postures with real caregiver labels", async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date("2026-12-11T11:58:24-08:00"));
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.38");
    for (const [type, minutes] of [
      ["pee", 30],
      ["poop", 25],
      ["meal", 4],
    ]) {
      await sync.enqueue("create", crypto.randomUUID(), {
        type,
        time: Date.now() - minutes * 60000,
        time_precision: "exact",
        who: "us",
        ...(type === "meal"
          ? { foods: ["Turkey and rice with pumpkin", "Chicken"] }
          : {}),
      });
    }
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  const meal = page.locator(".meal-chip");
  await expect(meal).toContainText("Turkey");
  await expect(meal).toContainText("Brandon");
  await expect(meal).toContainText("11:54 AM");
  for (const [width, height] of [
    [320, 510],
    [320, 568],
    [375, 667],
    [390, 613],
    [540, 676],
    [540, 720],
    [575, 601],
    [669, 951],
    [480, 320],
    [520, 315],
    [568, 320],
    [640, 360],
    [640, 520],
    [720, 540],
    [800, 700],
    [840, 520],
    [951, 669],
    [1024, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const controls = [
              ...document.querySelectorAll(
                "#care-actions button,#log-row button",
              ),
            ];
            const nav = document
              .getElementById("tabbar")
              .getBoundingClientRect();
            const end = nav.width > nav.height ? nav.top : innerHeight;
            return [
              controls.length,
              document.documentElement.scrollWidth <= innerWidth + 1,
              controls.every((el) => {
                const r = el.getBoundingClientRect();
                return (
                  r.width >= 44 &&
                  r.height >= 44 &&
                  r.top >= 0 &&
                  r.bottom <= end + 1 &&
                  r.left >= 0 &&
                  r.right <= innerWidth + 1 &&
                  el.scrollWidth - el.clientWidth <= 1
                );
              }),
              [
                ...document.querySelectorAll("#care-actions .tm,.meal-time"),
              ].every((el) => el.getBoundingClientRect().height < 38),
            ];
          }),
        { message: "usable controls at " + width + "x" + height },
      )
      .toEqual([6, true, true, true]);
  }
  const shortcut = page.locator("#console-history [data-open]").first();
  await expect(shortcut).toBeVisible();
  await expect(shortcut).toContainText("Poop");
  await shortcut.click();
  await expect(page.locator("#dialog-title")).toHaveText("Poop");
  await expect(page.locator("#dialog")).toHaveAttribute("data-side", "right");
  await page.locator("#dialog-close").click();
  await page.setViewportSize(UPRIGHT);
  await expect(shortcut).toBeHidden();
  await expect
    .poll(async () =>
      Math.abs(
        (await box(page, "#care-actions [data-log=poop]")).top -
          (await box(page, ".meal-chip")).top,
      ),
    )
    .toBeLessThan(2);
  await meal.click();
  await expect(page.locator("#meal-context")).toContainText("Turkey and rice");
  expect(errors).toEqual([]);
});

test("a save never covers the next quick log on a small screen or after rotation", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 613 });
  const errors = await join(page, code(info));
  await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
  await page.locator("#care-actions [data-log=pee]").tap();
  const clear = () =>
    page.evaluate(() => {
      const box = document.getElementById("toast").getBoundingClientRect();
      if (
        !box.height ||
        box.top < 0 ||
        box.left < 0 ||
        box.bottom > innerHeight ||
        box.right > innerWidth
      )
        return false;
      const controls = document.querySelectorAll(
        "#care-actions button,#log-row button,#settings,#sync-chip,#tabbar button",
      );
      const touches = [...controls].some((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width &&
          r.height &&
          r.right > box.left &&
          r.left < box.right &&
          r.bottom > box.top &&
          r.top < box.bottom
        );
      });
      const buttons = [...document.querySelectorAll("#toast button")];
      return (
        !touches &&
        buttons.length === 5 &&
        buttons.every((b) => {
          const r = b.getBoundingClientRect();
          return r.width >= 44 && r.height >= 44;
        })
      );
    });
  for (const [width, height] of [
    [390, 613],
    [568, 320],
    [320, 568],
    [520, 315],
    [740, 290],
    [951, 669],
    [669, 951],
    [390, 613],
  ]) {
    await page.setViewportSize({ width, height });
    await expect.poll(clear, { message: width + "×" + height }).toBe(true);
  }
  // If the user scrolls the room offscreen, the toast should not sit on Pee.
  await page.evaluate(() =>
    window.scrollBy(
      0,
      document.getElementById("room-wrap").getBoundingClientRect().bottom,
    ),
  );
  await expect.poll(clear).toBe(true);
  await page.locator("#log-row [data-log=meal]").tap();
  await expect(page.locator("#meal-context")).toBeVisible();
  await expect(page.locator("#toast")).toBeVisible();
  expect(errors).toEqual([]);
});
