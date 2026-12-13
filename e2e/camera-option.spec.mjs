import { test, expect } from "@playwright/test";
import { code, join, toast } from "./helpers.mjs";
const poop = '#care-actions [data-log="poop"]';
const photo = "public/photos/winnie-wall.jpg";
const choice = (page) =>
  page.getByRole("switch", { name: "Open camera on Poop" });
const entries = (page) =>
  page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.35");
    return sync.view().events.filter((e) => e.type === "poop" && !e.deletedAt);
  });
const upToDate = (page) =>
  expect(page.locator("#sync-status")).toHaveText("Up to date");
async function enable(page) {
  await page.locator("#settings").click();
  await expect(choice(page)).toHaveAttribute("aria-checked", "false");
  await choice(page).click();
  await expect(choice(page)).toHaveAttribute("aria-checked", "true");
  await page.locator("#dialog-close").click();
  await expect(page.locator(poop)).toHaveAccessibleName(/and open camera/);
}
async function snap(page) {
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 4500 }),
    page.locator(poop).click(),
  ]);
  expect(await picker.element().getAttribute("id")).toBe("camera-input");
  expect(picker.isMultiple()).toBe(false);
  return picker;
}

test("camera shortcut is opt-in after a real photo and survives a reload without adding a second prompt", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  let requests = 0;
  page.on("filechooser", () => requests++);
  await page.locator(poop).click();
  await expect(page.locator("#quick-time")).toBeVisible();
  expect(requests).toBe(0);
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.locator("#dialog [data-photo-camera]").click(),
  ]);
  await picker.setFiles(photo);
  await expect(page.locator("#dialog-title")).toHaveText("Photo saved");
  await expect(choice(page)).toHaveAttribute("aria-checked", "false");
  await choice(page).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await upToDate(page);
  await page.reload();
  await upToDate(page);
  await expect(page.locator(poop)).toHaveAccessibleName(/and open camera/);
  expect(requests).toBe(1);
  const second = await snap(page);
  await second.setFiles(photo);
  await expect(toast(page)).toContainText("Poop and photo saved");
  await expect(page.locator("#dialog")).toBeHidden();
  await page
    .locator("#toast-actions")
    .getByRole("button", { name: "Review" })
    .click();
  await expect(page.locator("#dialog-title")).toHaveText("Poop");
  await expect(page.locator("#dialog [data-keep-photo]")).toHaveText(
    "Keep in Winnie",
  );
  await upToDate(page);
  const data = await entries(page);
  expect(data.map((e) => e.photos.length)).toEqual([1, 1]);
  expect(data[0].photos[0].id).not.toBe(data[1].photos[0].id);
  expect(requests).toBe(2);
  expect(errors).toEqual([]);
});

test("cancelling a direct camera request leaves Undo, while Earlier never starts the camera", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await enable(page);
  let requests = 0;
  page.on("filechooser", () => requests++);
  const picker = await snap(page);
  await picker.setFiles([]);
  await expect(page.locator("#undo-quick")).toBeVisible();
  expect(await entries(page)).toHaveLength(1);
  await page.locator("#undo-quick").click();
  await upToDate(page);
  expect(await entries(page)).toHaveLength(0);
  await page.locator('[data-act="earlier"]').click();
  await page.locator('[data-early-type="poop"]').click();
  await page.locator("[data-early-save]").click();
  await upToDate(page);
  expect(await entries(page)).toHaveLength(1);
  expect(requests).toBe(1);
  await page.locator("#settings").click();
  await choice(page).click();
  await page.locator("#dialog-close").click();
  await expect(page.locator(poop)).not.toHaveAccessibleName(/and open camera/);
  await page.locator(poop).click();
  await expect(page.locator("#undo-quick")).toBeVisible();
  expect(requests).toBe(1);
  expect(errors).toEqual([]);
});

test("camera works with a pending offline log, a single fix and a rotated screen", async ({
  page,
  context,
  browserName,
}, info) => {
  await page.addInitScript(() => {
    window.reads = 0;
    navigator.geolocation.getCurrentPosition = (ok) => {
      window.reads++;
      ok({
        coords: { latitude: 37.77, longitude: -122.4, accuracy: 12 },
        timestamp: Date.now(),
      });
    };
  });
  const errors = await join(page, code(info), "kim");
  await enable(page);
  // On Windows WebKit, setOffline also fails reads from local File and
  // Blob objects. Disconnect HTTP and the online signal independently there.
  const webkit = browserName === "webkit";
  const disconnect = (route) => route.abort("internetdisconnected");
  if (webkit) {
    await context.route(/^https?:/, disconnect);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "onLine", {
        value: false,
        configurable: true,
      });
      window.dispatchEvent(new Event("offline"));
    });
  } else await context.setOffline(true);
  try {
    const picker = await snap(page);
    await page.setViewportSize({ width: 951, height: 669 });
    await picker.setFiles(photo);
    await expect(toast(page)).toContainText("Poop and photo saved");
    const data = await entries(page);
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ pending: true, loggedBy: "kim" });
    expect(data[0].photos).toHaveLength(1);
    expect(await page.evaluate(() => window.reads)).toBe(1);
  } finally {
    if (webkit) {
      await context.unroute(/^https?:/, disconnect);
      await page.evaluate(() => {
        delete navigator.onLine;
        window.dispatchEvent(new Event("online"));
      });
    } else await context.setOffline(false);
  }
  await upToDate(page);
  await page.reload();
  await upToDate(page);
  const data = await entries(page);
  expect(data).toHaveLength(1);
  expect(data[0]).toMatchObject({
    loggedBy: "kim",
    placePin: { accuracy: 12 },
  });
  expect(data[0].photos).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("an unreadable picture leaves the quick log and retry controls intact", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await enable(page);
  const picker = await snap(page);
  await picker.setFiles({
    name: "unreadable.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("broken"),
  });
  await expect(page.locator("#form-error")).toContainText(
    "could not be opened",
  );
  await expect(page.locator("#undo-quick")).toBeEnabled();
  await expect(page.locator("#dialog [data-photo-library]")).toBeEnabled();
  expect((await entries(page)).map((e) => e.photos.length)).toEqual([0]);
  expect(errors).toEqual([]);
});

test("photo preparation keeps Undo and the correction buttons from racing the attachment", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await enable(page);
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.resumeCapture = () => original.apply(this, args);
    };
  });
  const picker = await snap(page);
  await picker.setFiles(photo);
  await expect(page.locator("#photo-progress")).toHaveText("Saving photo…");
  await expect(page.locator("#undo-quick")).toBeDisabled();
  await expect(page.locator("#quick-time")).toBeDisabled();
  await expect(page.locator("[data-photo-camera]")).toBeDisabled();
  await page.waitForFunction(() => typeof window.resumeCapture === "function");
  await page.evaluate(() => window.resumeCapture());
  await expect(toast(page)).toContainText("Poop and photo saved");
  await upToDate(page);
  expect((await entries(page)).map((e) => e.photos.length)).toEqual([1]);
  expect(errors).toEqual([]);
});

test("late file after a cancelled camera request cannot land on the next entry", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await enable(page);
  const first = await snap(page);
  await page.locator("#camera-input").dispatchEvent("cancel");
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await page.locator("#settings").click();
  await choice(page).click();
  await page.locator("#dialog-close").click();
  await page.locator(poop).click();
  await expect(page.locator("#undo-quick")).toBeVisible();
  await first.setFiles(photo);
  await upToDate(page);
  await expect(page.locator("#dialog-title")).toHaveText("Poop photo");
  expect((await entries(page)).map((e) => e.photos.length)).toEqual([0, 0]);
  expect(errors).toEqual([]);
});
