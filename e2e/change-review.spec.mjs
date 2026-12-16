import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

const ready = (page) =>
  expect(page.locator("#sync-status")).toHaveText("Up to date");
const refresh = (page) =>
  page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    await sync.refresh();
  });
const read = (page) =>
  page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    return sync.view().events.find((x) => x.id === "dinner");
  });
const edit = async (page, payload) => {
  await page.evaluate(async (p) => {
    const { sync } = await import("/app/services.js?v=4.39");
    await sync.enqueue("edit", "dinner", p);
  }, payload);
  await ready(page);
};
const review = async (page) => {
  await expect(page.locator("#sync-status")).toHaveText("1 to review");
  await page.locator("#sync-chip").click();
  await page.locator('#dialog [data-act="review"]').click();
  await expect(page.locator(".change-card")).toBeVisible();
};
async function devices(page, browser, info, run) {
  const shared = code(info);
  const errors = await join(page, shared);
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.39");
    await sync.enqueue("create", "dinner", {
      type: "meal",
      time: Date.now() - 300000,
      foods: ["Chicken"],
      note: "Original",
      time_precision: "exact",
      who: "us",
    });
  });
  await ready(page);
  const other = await browser.newContext({ ...info.project.use });
  try {
    const kim = await other.newPage();
    const peer = await join(kim, shared, "kim");
    await ready(kim);
    await run(kim);
    expect(peer).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await page.context().setOffline(false);
    await other.close();
  }
}

test("applying my offline note preserves the meal and time Kim corrected on the other phone", async ({
  page,
  browser,
}, info) => {
  await devices(page, browser, info, async (kim) => {
    await page.context().setOffline(true);
    await page.locator("#log-row [data-log=meal]").click();
    await page.locator('[data-last-meal="dinner"]').click();
    await page.locator('[data-edit="dinner"]').click();
    await page.locator('#event-form [name="note"]').fill("Ate it all");
    await page.locator('#event-form [type="submit"]').click();
    await expect(page.locator("#sync-status")).toContainText("not sent");
    const time = (await read(kim)).time - 25 * 60000;
    await edit(kim, { foods: ["Salmon"], time, note: "Half a pouch" });
    await page.context().setOffline(false);
    await review(page);
    await expect(page.locator(".change-side.local")).toContainText(
      "Ate it all",
    );
    await expect(page.locator(".change-side.local")).not.toContainText(
      "Chicken",
    );
    await expect(page.locator(".change-side.shared")).toContainText("Kim");
    await expect(page.locator(".change-side.shared")).toContainText(
      "Half a pouch",
    );
    await expect(page.locator(".change-card")).toContainText("Salmon");
    await page.locator("[data-mine=yes]").click();
    await ready(page);
    await refresh(kim);
    expect(await read(kim)).toMatchObject({
      foods: ["Salmon"],
      note: "Ate it all",
      time,
    });
  });
});

test("a second partner edit invalidates the decision without moving the buttons", async ({
  page,
  browser,
}, info) => {
  await devices(page, browser, info, async (kim) => {
    await page.context().setOffline(true);
    await page.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.39");
      await sync.enqueue("edit", "dinner", { note: "Mine" });
    });
    await edit(kim, { note: "First update" });
    await page.context().setOffline(false);
    await review(page);
    await edit(kim, { note: "A newer note" });
    await refresh(page);
    await expect(page.locator("[data-mine=yes]")).toBeDisabled();
    await page.getByRole("button", { name: "Review latest" }).click();
    await expect(page.locator(".change-side.shared")).toContainText(
      "A newer note",
    );
    await page.getByRole("button", { name: "Keep shared version" }).click();
    await ready(page);
    expect((await read(page)).note).toBe("A newer note");
  });
});

test("reviewing one change never sends a separate deletion behind it", async ({
  page,
  browser,
}, info) => {
  await devices(page, browser, info, async (kim) => {
    await page.context().setOffline(true);
    await page.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.39");
      await sync.enqueue("edit", "dinner", { note: "Mine" });
      await sync.enqueue("delete", "dinner");
    });
    await edit(kim, { note: "Shared update" });
    await page.context().setOffline(false);
    await review(page);
    await expect(page.locator(".change-card")).toContainText("One more change");
    await page.getByRole("button", { name: "Keep shared version" }).click();
    await expect(page.locator(".change-side.local")).toContainText(
      "Remove this entry",
    );
    await expect(
      page.getByRole("button", { name: "Remove entry", exact: true }),
    ).toBeHidden();
    await page.locator(".change-card summary").click();
    await expect(
      page.getByRole("button", { name: "Remove entry", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep shared version" }).click();
    await ready(page);
    await refresh(kim);
    expect((await read(kim)).deletedAt).toBeFalsy();
    expect((await read(kim)).note).toBe("Shared update");
  });
});

async function openDinner(page) {
  await page.locator("#log-row [data-log=meal]").click();
  await page.locator('[data-last-meal="dinner"]').click();
}
test("an entry changed between detail, removal and confirmation is kept until seen again", async ({
  page,
  browser,
}, info) => {
  await devices(page, browser, info, async (kim) => {
    await openDinner(page);
    await edit(kim, { note: "First edit" });
    await refresh(page);
    await page.locator('[data-delete="dinner"]').click();
    await expect(page.locator(".changed-log")).toContainText("Check it");
    await expect(page.locator(".entry-detail")).toContainText("First edit");
    await page.locator('[data-delete="dinner"]').click();
    await expect(page.locator("#dialog-title")).toHaveText(
      "Remove this entry?",
    );
    await edit(kim, { note: "Another change" });
    await refresh(page);
    await page.locator("#confirm-removal").click();
    await expect(page.locator(".changed-log")).toBeVisible();
    await expect(page.locator(".entry-detail")).toContainText("Another change");
    expect((await read(page)).deletedAt).toBeFalsy();
    await page.locator('[data-delete="dinner"]').click();
    await page.locator("#confirm-removal").click();
    await expect(page.locator("#dialog")).toBeHidden();
    await page.locator("#undo").click();
    await ready(page);
    await refresh(kim);
    const meal = await read(kim);
    expect(meal.deletedAt).toBeFalsy();
    expect(meal.note).toBe("Another change");
  });
});
test("photo removal shows the right photo and Undo keeps its date and Winnie selection", async ({
  page,
  browser,
}, info) => {
  await devices(page, browser, info, async (kim) => {
    await openDinner(page);
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator("#dialog [data-photo-camera]").click(),
    ]);
    await picker.setFiles("public/photos/winnie-wall.jpg");
    await expect(page.locator("[data-keep-photo]")).toBeVisible();
    await page.locator("[data-keep-photo]").click();
    await expect(page.locator("[data-keep-photo]")).toHaveText(
      "Kept in Winnie",
    );
    await ready(page);
    const [before] = (await read(page)).photos;
    expect(before.metadata.capturedAt).toBeTruthy();
    await page.locator("[data-remove-photo]").click();
    await expect(page.locator(".changed-log")).toHaveCount(0);
    await expect(page.locator("#dialog-title")).toHaveText(
      "Remove this photo?",
    );
    await expect(page.locator(".change-photo img")).toHaveAttribute(
      "src",
      /^blob:/,
    );
    await page.locator("#confirm-removal").click();
    await expect(page.locator("#dialog")).toBeHidden();
    await expect(page.locator("#toast-text")).toHaveText("Photo removed");
    expect((await read(page)).photos).toHaveLength(0);
    await page.locator("#undo").click();
    await expect(page.locator("#toast-text")).toHaveText("Undone");
    await ready(page);
    await refresh(kim);
    const photos = (await read(kim)).photos;
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({
      id: before.id,
      metadata: before.metadata,
      keepsake: true,
    });
  });
});
