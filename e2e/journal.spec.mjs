import { test, expect } from "@playwright/test";
import { code, join, goMemories, goPhotos } from "./helpers.mjs";

async function seed(page, info) {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.41");
    const photo = await (await fetch("/photos/winnie-wall.jpg")).blob();
    const base = Date.parse("2025-12-25T07:30:00-08:00");
    sync.photo = async () => photo;
    const row = {
      time: base,
      who: "us",
      loggedBy: "kim",
      source: "manual",
      time_precision: "exact",
    };
    await sync.change((d) => {
      d.snapshot.events = [
        {
          ...row,
          id: "breakfast",
          type: "meal",
          time: base - 5400000,
          foods: ["Salmon"],
        },
        {
          ...row,
          id: "walk",
          type: "poop",
          tags: ["firm"],
          photos: [{ id: "care-1" }, { id: "care-2" }],
        },
        { ...row, id: "pee", type: "pee", time: base + 1200000 },
        {
          ...row,
          id: "meal",
          type: "meal",
          time: base - 6 * 86400000,
          photos: [{ id: "care-3" }],
        },
        {
          ...row,
          id: "gifts",
          type: "moment",
          note: "A new tennis ball",
          time: base + 3 * 3600000,
          photos: [{ id: "green" }, { id: "red" }],
        },
        {
          ...row,
          id: "park",
          type: "moment",
          time: base - 30 * 86400000,
          photos: [{ id: "yellow" }],
        },
      ];
    });
  });
  return errors;
}

test("compare exact care pictures, navigate the associated meal, then return to a filtered album", async ({
  page,
}, info) => {
  const errors = await seed(page, info);
  await goPhotos(page);
  await expect(page.locator("#photo-count")).toHaveText("3 photos");
  await expect(page.locator('#photo-items [data-photo^="care-"]')).toHaveCount(
    0,
  );
  const captioned = page.locator('[data-browse-photo="green"]');
  await expect(captioned).toHaveAccessibleName("25 A new tennis ball");
  await expect(captioned).toHaveAccessibleDescription("Winnie, Dec 25, 2025");
  await expect(page.locator('[data-browse-photo="yellow"]')).toHaveAccessibleName(
    "Winnie, Nov 25, 2025",
  );
  await page.locator("#photo-month").selectOption("2025-11");
  await expect(page.locator("#photo-count")).toHaveText("1 photo");
  await page.locator("#photo-newer").click();
  await expect(page.locator("#photo-count")).toHaveText("2 photos");
  await page.locator("#photo-collection").selectOption("care-photos");
  await expect(page.locator("#photo-count")).toHaveText("3 photos");
  const care = page.locator('[data-browse-photo="care-2"]');
  await expect(care).toHaveAccessibleName(/25 Firm 7:30 AM/);
  await expect(care).toHaveAccessibleDescription(/Poop, Dec 25, 2025/);
  await care.click();
  await expect(page.locator(".print-detail .detail-photo")).toHaveAttribute(
    "data-photo",
    "care-2",
  );
  await expect(page.locator(".print-meal")).toContainText("Salmon");
  await page.locator("#print-compare").click();
  const pair = page.locator(".comparing .detail-photo");
  await expect(pair).toHaveCount(2);
  await expect(pair.first()).toHaveAttribute("data-photo", "care-2");
  await expect(pair.last()).toHaveAttribute("data-photo", "care-3");
  await page.locator("#print-choose").selectOption("0");
  await expect(pair.last()).toHaveAttribute("data-photo", "care-1");
  await page.setViewportSize({ width: 951, height: 669 });
  const halves = await pair.evaluateAll((images) =>
    images.map((i) => [
      i.getBoundingClientRect().left,
      i.getBoundingClientRect().right,
    ]),
  );
  expect(halves[0][1]).toBeLessThan(476);
  expect(halves[1][0]).toBeGreaterThan(475);
  await page.locator(".print-meal").last().click();
  await expect(page.locator(".entry-detail")).toContainText("Salmon");
  await page.locator(".entry-return").click();
  await expect(pair.last()).toHaveAttribute("data-photo", "care-1");
  await page.setViewportSize({ width: 320, height: 568 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector("#dialog").scrollWidth <= innerWidth,
      ),
    )
    .toBe(true);
  await page.locator("#print-compare").click();
  await page.locator("[data-photo-replay]").click();
  await expect(page.locator("#day-replay")).toBeVisible();
  await page.locator("#replay-close").click();
  await expect(page.locator(".print-detail .detail-photo")).toHaveAttribute(
    "data-photo",
    "care-2",
  );
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.41");
    await sync.change((d) => {
      d.snapshot.events.find((e) => e.id === "walk").photos.pop();
    });
  });
  await expect(page.locator("#dialog .print-reader")).toHaveCount(0);
  await expect(page.locator("#dialog")).toContainText("no longer");
  await page.locator("#dialog-close").click();
  await expect(page.locator("#photo-count")).toHaveText("2 photos");
  expect(errors).toEqual([]);
});

test("Timeline opens a recorded day, its real entries and replay without exposing care pictures", async ({
  page,
}, info) => {
  const errors = await seed(page, info);
  await goMemories(page);
  await expect(page.locator("#journal-month")).toHaveValue("2025-12");
  await expect(page.locator("#journal-index img")).toHaveCount(1);
  await expect(page.locator("#journal-index img")).toHaveAttribute(
    "data-photo",
    "green",
  );
  await page.locator("#journal-older").click();
  await expect(page.locator("#journal-month")).toHaveValue("2025-11");
  await page.locator("#journal-newer").click();
  await page.locator('[data-journal-day="2025-12-25"]').click();
  await expect(page.locator("#journal-day img[data-photo]")).toHaveCount(2);
  await expect(page.locator('#journal-day [data-photo^="care-"]')).toHaveCount(
    0,
  );
  await expect(page.locator("#journal-day .journal-list button")).toHaveCount(
    4,
  );
  await page.locator('#journal-day [data-browse-photo="red"]').click();
  await expect(page.locator(".print-reader .detail-photo")).toHaveAttribute(
    "data-photo",
    "red",
  );
  await page.locator("#print-return").click();
  await expect(page.locator("#journal-day")).toBeVisible();
  await page.locator('[data-journal-source="breakfast"]').click();
  await expect(page.locator(".entry-detail")).toContainText("Salmon");
  await page.locator(".entry-return").click();
  await page.locator("#journal-play").click();
  await expect(page.locator("#replay-date")).toContainText("Dec 25");
  await page.locator("#replay-close").click();
  await expect(page.locator("#journal-day")).toContainText("Salmon");
  await page.locator("#dialog-close").click();
  await page.locator("#journal-month").selectOption("2025-07");
  await page.locator('[data-journal-day="2025-07-25"]').click();
  await expect(page.locator("#journal-day")).toContainText("Winnie was born");
  await expect(page.locator("#journal-play")).toHaveCount(0);
  expect(errors).toEqual([]);
});
