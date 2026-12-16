import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

const ready = (page) =>
  expect(page.locator("#sync-status")).toHaveText("Up to date");
async function add(page, type, what) {
  if (type === "meal") {
    await page.locator("#log-row [data-log=meal]").click();
    await page.locator("#custom-food input").fill(what);
    await page.locator('#custom-food [type="submit"]').click();
  } else {
    await page.locator('[data-act="more"]').click();
    await page.locator('[data-new-type="medication"]').click();
    await page.locator("#event-form [name=note]").fill(what);
    await page.locator("#event-form [type=submit]").click();
  }
  await expect(page.locator("#dialog")).toBeHidden();
}
async function rows(page, type) {
  return page.evaluate(async (type) => {
    const { sync } = await import("/app/services.js?v=4.35");
    await sync.refresh();
    return sync
      .view()
      .events.filter(
        (e) => e.type === type && e.id !== "demo-meal" && !e.deletedAt,
      );
  }, type);
}
for (const type of ["meal", "medication"]) {
  const meal = type === "meal";
  for (const keepBoth of [true, false]) {
    test(
      "a " +
        type +
        " saved offline is checked against the other phone on reconnect, separate = " +
        keepBoth,
      async ({ page, browser }, info) => {
        const shared = code(info),
          at = new Date("2026-12-11T17:30:00-08:00");
        await page.clock.setFixedTime(at);
        const errors = await join(page, shared);
        const other = await browser.newContext({ ...info.project.use });
        try {
          const kim = await other.newPage();
          await kim.clock.setFixedTime(at);
          const peer = await join(kim, shared, "kim");
          for (const p of [page, kim])
            await p.evaluate(() =>
              localStorage.setItem("winnie:auto-place", "off"),
            );
          if (meal)
            await page.evaluate(() => {
              localStorage.removeItem("winnie:auto-place");
              navigator.geolocation.getCurrentPosition = (done) =>
                done({
                  coords: { latitude: 37, longitude: -122, accuracy: 8 },
                  timestamp: Date.now(),
                });
            });
          await page.context().setOffline(true);
          const mine = meal ? "Salmon" : "My sample note",
            theirs = meal ? "Chicken" : "Partner sample";
          await add(page, type, mine);
          await expect(page.locator("#sync-status")).toContainText(
            meal ? "2 not sent" : "1 not sent",
          );
          await add(kim, type, theirs);
          await ready(kim);
          await page.context().setOffline(false);
          await expect(page.locator("#sync-status")).toHaveText("1 to review", {
            timeout: 4000,
          });
          await page.reload();
          await expect(page.locator("#sync-status")).toHaveText("1 to review");
          if (meal)
            await page
              .getByRole("button", { name: "Check meal", exact: true })
              .click();
          else {
            await page.locator("#sync-chip").click();
            await page.locator('#dialog [data-act="review"]').click();
          }
          await expect(page.locator(".change-side.shared")).toContainText(
            theirs,
          );
          await expect(page.locator(".change-side.local")).toContainText(mine);
          if (meal)
            await expect(page.locator(".change-card")).toContainText(
              "location pin",
            );
          expect(await rows(kim, type)).toHaveLength(1);
          await page
            .getByRole("button", {
              name: keepBoth ? "Log separately" : "Keep shared version",
            })
            .click();
          await ready(page);
          for (const p of [page, kim]) {
            const found = await rows(p, type);
            expect(found.map((e) => e.loggedBy).sort()).toEqual(
              keepBoth ? ["brandon", "kim"] : ["kim"],
            );
            for (const row of found) {
              expect(row.checkedNearby).toBeUndefined();
              expect(!!row.placePin).toBe(meal && row.loggedBy === "brandon");
              expect(meal ? row.foods[0] : row.note).toBe(
                row.loggedBy === "kim" ? theirs : mine,
              );
            }
          }
          expect(errors).toEqual([]);
          expect(peer).toEqual([]);
        } finally {
          await page.context().setOffline(false);
          await other.close();
        }
      },
    );
  }
}

test("the pending meal can be saved after Kim corrects then removes her entry", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const other = await browser.newContext(info.project.use);
  try {
    const kim = await other.newPage();
    const peer = await join(kim, shared, "kim");
    for (const p of [page, kim])
      await p.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
    await page.context().setOffline(true);
    await add(page, "meal", "Turkey");
    await add(kim, "meal", "Salmon");
    await ready(kim);
    await page.context().setOffline(false);
    await expect(page.locator("#sync-status")).toHaveText("1 to review");
    await page.getByRole("button", { name: "Check meal", exact: true }).click();
    await expect(page.locator(".change-side.shared")).toContainText("Salmon");
    const [dinner] = await rows(kim, "meal");
    for (const kind of ["edit", "delete"]) {
      await kim.evaluate(
        async ({ id, kind }) => {
          const { sync } = await import("/app/services.js?v=4.35");
          await sync.enqueue(
            kind,
            id,
            kind === "edit" ? { foods: ["Beef"] } : {},
          );
        },
        { id: dinner.id, kind },
      );
      await ready(kim);
      await rows(page, "meal");
      await expect(
        page.getByRole("button", { name: "Log separately" }),
      ).toBeDisabled();
      await page.locator("[data-latest-choice]").click();
      await expect(page.locator(".change-side.shared")).toContainText(
        kind === "edit" ? "Beef" : "Entry removed",
      );
    }
    await page.getByRole("button", { name: "Log mine" }).click();
    await ready(page);
    const sharedMeals = await rows(kim, "meal");
    expect(sharedMeals).toHaveLength(1);
    expect(sharedMeals[0]).toMatchObject({
      foods: ["Turkey"],
      loggedBy: "brandon",
    });
    expect(errors).toEqual([]);
    expect(peer).toEqual([]);
  } finally {
    await page.context().setOffline(false);
    await other.close();
  }
});
