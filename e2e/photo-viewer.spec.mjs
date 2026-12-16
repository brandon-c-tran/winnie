import { test, expect } from "@playwright/test";
import { join, code, goPhotos } from "./helpers.mjs";

async function album(page, info) {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    const picture = await (await fetch("/photos/winnie-wall.jpg")).blob();
    window.lookups = 0;
    sync.photo = async () => {
      window.lookups++;
      if (window.noPhoto) throw new Error("offline");
      return picture;
    };
    await sync.change((d) => {
      d.snapshot.events = [0, 1, 2].map((i) => ({
        id: "record" + i,
        loggedBy: "brandon",
        source: "manual",
        type: "poop",
        time: Date.parse("2026-10-11T18:12:00-07:00") - 3600000 * i,
        time_precision: "exact",
        photos: [{ id: "image" + i }],
      }));
    });
  });
  await goPhotos(page);
  await page.locator("#photo-collection").selectOption("care-photos");
  await page.locator('[data-browse-photo="image0"]').click();
  await page.locator("#print-compare").click();
  await expect(page.locator('.photo-expand[data-state="ready"]')).toHaveCount(
    2,
  );
  return errors;
}
test("enlarge, switch photos without changing the pair, pan, rotate and return", async ({
  page,
}, info) => {
  const errors = await album(page, info);
  await page.setViewportSize({ width: 320, height: 568 });
  const photos = page.locator(".comparing .photo-expand");
  const count = await page.evaluate(() => window.lookups);
  await photos.first().tap();
  const viewer = page.locator("#photo-viewer");
  const active = viewer.locator(".current");
  await expect(viewer).toBeVisible();
  await expect(viewer.locator(".zoom-dates button").first()).toContainText(
    "6:12 PM",
  );
  await expect(viewer.locator(".zoom-dates button").last()).toContainText(
    "5:12 PM",
  );
  await expect(viewer.locator("[data-zoom-close]")).toBeInViewport({
    ratio: 0.95,
  });
  await active.locator("[data-more]").click();
  await expect(active.locator("[data-fit]")).toHaveText("1.5×");
  await viewer.locator(".zoom-dates button").last().click();
  await expect(active.locator("[data-fit]")).toHaveText("1×");
  const stage = active.locator(".zoom-stage");
  await stage.dblclick();
  await expect(active.locator("[data-fit]")).toHaveText("2.5×");
  const rect = await stage.boundingBox(),
    x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  const position = () =>
    stage
      .locator("img")
      .evaluate(
        (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41,
      );
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(position).toBeLessThan(-40);
  await active.locator("[data-fit]").click();
  await expect.poll(position).toBe(0);
  for (const [width, height] of [
    [951, 669],
    [669, 951],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(viewer.locator(".zoom-stage:visible")).toHaveCount(2);
    await expect
      .poll(async () => {
        const rects = await viewer
          .locator(".zoom-stage")
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
        return width > height
          ? rects[0].right < width / 2 && rects[1].left > width / 2
          : rects[0].bottom < height / 2 && rects[1].top > height / 2;
      })
      .toBe(true);
    await expect(viewer.locator("[data-fit]").first()).toHaveText("1.5×");
  }
  await viewer.locator("[data-zoom-close]").click();
  await expect(viewer).toHaveCount(0);
  await expect(page.locator(".comparing .detail-photo").last()).toHaveAttribute(
    "data-photo",
    "image1",
  );
  expect(await page.evaluate(() => window.lookups)).toBe(count);
  await page.locator("#print-next").click();
  await expect(page.locator(".comparing .detail-photo").last()).toHaveAttribute(
    "data-photo",
    "image2",
  );
  await page
    .locator('.comparing .photo-expand[data-state="ready"]')
    .first()
    .click();
  await expect(viewer).toBeVisible();
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    await sync.change((d) => {
      d.snapshot.events.find((e) => e.id === "record0").photos = [];
    });
  });
  await expect(viewer).toHaveCount(0);
  await expect(page.locator(".comparing")).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("retry a failed entry image without losing the log or making extra reads", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    const photo = await (await fetch("/photos/winnie-wall.jpg")).blob();
    window.lookups = 0;
    sync.photo = async () => {
      window.lookups++;
      if (window.lookups === 1) throw Error("unavailable");
      return photo;
    };
    await sync.change((d) => {
      d.snapshot.events = [
        {
          id: "early",
          type: "poop",
          time: Date.now() - 864000000,
          source: "manual",
          loggedBy: "brandon",
          photos: [{ id: "picture" }],
        },
      ];
    });
    (await import("/app/entries.js?v=4.39")).detail("early");
  });
  const button = page.locator("#dialog .photo-expand");
  await expect(button).toHaveAccessibleName(/Try again/);
  await button.click();
  await expect(button).toHaveAttribute("data-state", "ready");
  await button.click();
  await expect(page.locator("#photo-viewer")).toBeVisible();
  const stage = page.locator(".zoom-stage");
  await stage.press("+");
  await expect(page.locator("[data-fit]")).toHaveText("1.5×");
  await stage.press("Escape");
  await expect(page.locator("#photo-viewer")).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => window.lookups)).toBe(2);
  expect(errors).toEqual([]);
});
