import { test, expect } from "@playwright/test";
import { code, join, goPhotos } from "./helpers.mjs";

const photo = "public/photos/winnie-smile.png";
async function setup(page, info) {
  await page.clock.setFixedTime(new Date("2026-12-11T19:00:00-08:00"));
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    localStorage.setItem("winnie:auto-place", "off");
    const { sync } = await import("/app/services.js?v=4.36");
    for (const [id, type, ago] of [
      ["morning", "poop", 605],
      ["evening", "poop", 63],
      ["later", "pee", 12],
    ]) {
      await sync.enqueue("create", id, {
        type,
        time: Date.now() - ago * 60000,
        who: "us",
        time_precision: "exact",
      });
    }
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  return errors;
}
const route = (page) => page.locator("#log-row [data-act=photo]").click();
const read = (page) =>
  page.evaluate(async () => {
    const { facts } = await import("/app/services.js?v=4.36");
    return facts()
      .filter((e) => e.photos?.length || e.type === "moment")
      .map((e) => [e.id, e.type, e.photos?.length]);
  });
test("a late photo attaches to the exact chosen record and stays out of the regular album", async ({
  page,
}, info) => {
  const errors = await setup(page, info);
  await route(page);
  await expect(page.locator("[data-photo-recent]")).toHaveCount(2);
  await expect(page.locator("[data-photo-recent=morning]")).toContainText(
    "8:55 AM",
  );
  await page.locator("[data-photo-recent=morning]").click();
  await page.locator("#library-input").setInputFiles(photo);
  await expect(page.locator("#dialog .detail-photo")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  expect(await read(page)).toEqual([["morning", "poop", 1]]);
  await page.locator("#dialog-close").click();
  await route(page);
  await expect(page.locator("[data-photo-recent]")).toHaveCount(1);
  await page.locator("#photo-composer textarea").fill("An unfinished caption");
  await expect(page.locator("#photo-recent-care")).toHaveCount(0);
  await page.locator("#dialog-close").click();
  await page.reload();
  await expect(page.locator("#today-view")).toBeVisible();
  await route(page);
  await expect(page.locator("#photo-composer textarea")).toHaveValue(
    "An unfinished caption",
  );
  await expect(page.locator("#photo-recent-care")).toHaveCount(0);
  await page.locator("#dialog-close").click();
  await goPhotos(page);
  await expect(page.locator("#photo-count")).toHaveText("0 photos");
  expect(errors).toEqual([]);
});
test("a correction underneath the system picker cannot attach the photo to a changed entry", async ({
  page,
}, info) => {
  const errors = await setup(page, info);
  await route(page);
  await page.locator("[data-photo-recent=evening]").click();
  await page.evaluate(async () => {
    const { facts, sync } = await import("/app/services.js?v=4.36");
    const original = facts().find((e) => e.id === "evening");
    await sync.enqueue(
      "edit",
      original.id,
      { time: Date.now() - 10 * 60000 },
      original.revision,
    );
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await page.locator("#library-input").setInputFiles(photo);
  await expect(page.locator("#form-error")).toContainText("entry changed");
  expect(await read(page)).toEqual([]);
  expect(errors).toEqual([]);
});
test("older care entries can be found beyond the first 40 matches", async ({
  page,
}, info) => {
  const errors = await join(page, code(info, "-large"));
  await goPhotos(page);
  await page.locator("#photo-collection").selectOption("care-photos");
  await page.locator("#story-add").click();
  await page.locator("#attach-search").fill("poop");
  const rows = page.locator("[data-attach-entry]");
  await expect(rows).toHaveCount(40);
  await page.locator("#attach-more").click();
  await expect(rows).toHaveCount(80);
  await expect(rows.nth(40)).toBeFocused();
  await page.locator("#attach-search").fill("chicken");
  await expect(rows.first()).toContainText("Meal");
  expect(errors).toEqual([]);
});
