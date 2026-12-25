import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { code, join, goMenu } from "./helpers.mjs";

const phone = { width: 390, height: 844 };
const book = { width: 951, height: 669 };
const tall = { width: 669, height: 951 };
const slim = { width: 568, height: 320 };

async function sample(page, who, shared) {
  await page.clock.setFixedTime(new Date("2026-12-05T17:30:00-08:00"));
  const errors = await join(page, shared, who);
  await page.evaluate(async (who) => {
    const { sync } = await import("/app/services.js?v=4.40");
    const put = (type, at) =>
      sync.enqueue("create", crypto.randomUUID(), {
        type,
        time: Date.parse(at),
        who: "us",
        time_precision: "exact",
      });
    for (let d = 1; d <= (who === "brandon" ? 8 : 4); d++)
      await put(
        who === "brandon" ? "pee" : "poop",
        `2026-11-0${d}T08:${who === "brandon" ? "15" : "23"}:00-08:00`,
      );
    if (who === "brandon") await put("meal", "2025-07-12T07:15:00-07:00");
  }, who);
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  return errors;
}

test("shared days link both caregivers to their own replay, across folds and back to Today", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const other = await browser.newContext({
    ...info.project.use,
    baseURL: info.project.use.baseURL,
  });
  try {
    await sample(await other.newPage(), "kim", shared);
    const errors = await sample(page, "brandon", shared);
    const snapshot = () =>
      page.evaluate(async () => {
        const { sync } = await import("/app/services.js?v=4.40");
        return sync.view().events.map((e) => [e.id, e.revision]);
      });
    const before = await snapshot();
    const today = page.locator("#year-link");
    await today.click();
    await page.locator("#annual-jump").click();
    await page.locator('[data-chapter-index="together"]').click();
    await expect(page.locator("#wrap-story")).toContainText("4 of the 8 days");
    await expect(page.locator("#wrapped h2")).toBeFocused();
    const current = page.locator(".together-pick > span");
    const initial = await current.textContent();
    await page.getByRole("button", { name: "Later shared day" }).click();
    await expect(current).not.toHaveText(initial);
    const day = await current.textContent();
    for (const size of [book, tall, slim, phone]) {
      await page.setViewportSize(size);
      await expect(current).toHaveText(day);
      await expect
        .poll(() =>
          page.evaluate(() => {
            const el = (id) => document.getElementById(id);
            const stage = el("year-stage"),
              index = el("annual-index");
            if (
              [document.documentElement, stage, index].some(
                (e) => e.scrollWidth > e.clientWidth + 1,
              )
            )
              return false;
            const a = stage.getBoundingClientRect(),
              b = index.getBoundingClientRect();
            if (innerWidth > innerHeight)
              return (
                Math.abs(a.right - innerWidth / 2) < 1 && a.right === b.left
              );
            if (innerWidth >= 600)
              return (
                Math.abs(a.bottom - innerHeight / 2) < 1 && a.bottom === b.top
              );
            return true;
          }),
        )
        .toBe(true);
    }
    for (const [i, who] of ["brandon", "kim"].entries()) {
      const entry = page.locator(".together-entry").nth(i);
      await entry.click();
      await expect(
        page.locator('#replay-list [aria-current="step"] .face'),
      ).toHaveAttribute("src", "/photos/" + who + "-pixel.png");
      await expect(page.locator("#replay-position strong")).toHaveText(
        i ? "Poop" : "Pee",
      );
      await page.locator("#replay-close").click();
      await expect(current).toHaveText(day);
    }
    await page.locator("#annual-return").click();
    await expect(today).toBeFocused();
    expect(await snapshot()).toEqual(before);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test("the year card stays local, renders both skies offline and saves the selected edition", async ({
  page,
}, info) => {
  const errors = await sample(page, "brandon", code(info));
  await goMenu(page, "insights");
  await page.locator("#wrap-expand").click();
  const cover = page.locator("#annual-cover canvas");
  await expect(cover).toHaveAttribute("data-stars", "8");
  await page.locator("#wrap-year").selectOption("2025");
  await expect(cover).toHaveAttribute("data-stars", "1");
  await expect(page.locator("#annual-dates")).toHaveText("2025");
  await page.context().setOffline(true);
  await page.locator("#annual-cover").click();
  const save = page.locator("#save-year-card");
  await expect(save).toHaveAttribute("href", /^data:image\/png;/);
  const first = await save.getAttribute("href");
  await page.getByRole("button", { name: "Moonlight" }).click();
  await expect(save).toHaveAttribute("href", /^data:image\/png;/);
  await expect(save).not.toHaveAttribute("href", first);
  await expect(page.locator("#year-print img")).toHaveJSProperty(
    "naturalWidth",
    1080,
  );
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Winnie-Wrapped-2025.png");
  const png = await readFile(await file.path());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  await page.locator("#dialog-close").click();
  await page.locator("#annual-return").click();
  await expect(page.locator("#wrap-expand")).toBeFocused();
  await expect(page.locator("#wrap-year")).toHaveValue("2025");
  expect(errors).toEqual([]);
});
