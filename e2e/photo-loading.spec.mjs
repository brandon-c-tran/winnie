import { test, expect } from "@playwright/test";
import { code, join, goPhotos } from "./helpers.mjs";

// Measure the reads before an image gets its src. Native lazy loading alone
// can't prevent all of these requests from going out at once.
async function gallery(page, info, unavailable = false) {
  const errors = await join(page, code(info));
  await page.evaluate(async (unavailable) => {
    const { sync } = await import("/app/services.js?v=4.39");
    const picture = await (await fetch("/photos/winnie-smile.png")).blob();
    const stats = (window.reads = {
      peak: 0,
      current: 0,
      total: 0,
      unavailable,
    });
    sync.photo = async (id) => {
      stats.total++;
      stats.current++;
      stats.peak = Math.max(stats.peak, stats.current);
      await new Promise((resolve) => setTimeout(resolve, 35));
      stats.current--;
      if (stats.unavailable) throw Error("Offline");
      return picture;
    };
    await sync.change((data) => {
      for (let n = 0; n < 95; n++)
        data.snapshot.events.push({
          id: "example-" + n,
          type: "poop",
          source: "manual",
          time: Date.now() - (n + 5) * 12 * 3600000,
          photos: [{ id: "sample-" + n }],
          loggedBy: "brandon",
          time_precision: "exact",
        });
    });
  }, unavailable);
  await goPhotos(page);
  await page.locator("#photo-collection").selectOption("care-photos");
  await expect(page.locator("#photo-items img[data-photo]")).toHaveCount(60);
  return errors;
}
const ready = async (image) => {
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((i) => i.complete && i.naturalWidth > 0))
    .toBe(true);
};
test("opening an album bounds reads, scrolls through long histories and reloads evicted photos", async ({
  page,
}, info) => {
  const errors = await gallery(page, info);
  const photos = page.locator("#photo-items img[data-photo]");
  await ready(photos.first());
  await expect.poll(() => page.evaluate(() => window.reads.current)).toBe(0);
  expect(await page.evaluate(() => window.reads.total)).toBeLessThan(15);
  for (const i of [7, 14, 21, 28, 35, 42, 49, 56, 59])
    await ready(photos.nth(i));
  await page.locator("#photo-more").click();
  await expect(photos).toHaveCount(95);
  await ready(photos.last());
  await expect.poll(() => page.evaluate(() => window.reads.current)).toBe(0);
  const stats = await page.evaluate(async () => {
    const { photoURLs } = await import("/app/services.js?v=4.39");
    return { ...window.reads, kept: photoURLs.size };
  });
  expect(stats.total).toBeGreaterThan(32);
  expect(stats.peak).toBeLessThanOrEqual(4);
  expect(stats.kept).toBeLessThanOrEqual(32);
  await ready(photos.first());
  await photos.first().click();
  await expect(page.locator("#dialog .detail-photo")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  expect(errors).toEqual([]);
});
test("the visible photo recovers when a connection returns, without leaving the gallery", async ({
  page,
}, info) => {
  const errors = await gallery(page, info, true);
  const first = page.locator("#photo-items img[data-photo]").first();
  await expect(first).toHaveAttribute("alt", /unavailable/);
  await expect.poll(() => page.evaluate(() => window.reads.current)).toBe(0);
  const attempts = await page.evaluate(async () => {
    const { hydratePhotos } = await import("/app/entries.js?v=4.39");
    const before = window.reads.total;
    for (let i = 0; i < 5; i++) hydratePhotos();
    return window.reads.total - before;
  });
  expect(attempts).toBe(0);
  await page.evaluate(() => {
    window.reads.unavailable = false;
    window.dispatchEvent(new Event("online"));
  });
  await ready(first);
  await expect(first).not.toHaveAttribute("alt", /unavailable/);
  expect(errors).toEqual([]);
});
