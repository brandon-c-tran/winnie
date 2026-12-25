import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { unzip } from "../tests/zip-reader.mjs";
import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

// WebKit routes service-worker-owned requests outside page.route.
test.use({ serviceWorkers: "block" });

test("the sync sheet checks backup health on demand and can retry offline", async ({
  page,
  context,
}, info) => {
  let checks = 0;
  page.on("request", (req) => {
    if (new URL(req.url()).searchParams.get("action") === "status") checks++;
  });
  const errors = await join(page, code(info));
  await page.locator("#sync-chip").click();
  const result = page.locator("#recovery-result");
  await expect(result).toBeHidden();
  expect(checks).toBe(0);
  await page.locator("#recovery-check summary").click();
  await expect(result).toContainText("First backup pending");
  await expect(result).toContainText("No devices subscribed");
  expect(checks).toBe(1);
  await context.setOffline(true);
  await expect(page.locator("#dialog-title")).toHaveText("Offline");
  await page.locator("#recovery-refresh").click();
  await expect(result).toContainText("Try again when connected");
  expect(checks).toBe(1);
  await context.setOffline(false);
  await expect(page.locator("#dialog-title")).toHaveText("Up to date");
  await page.locator("#recovery-refresh").click();
  await expect(result).toContainText("First backup pending");
  expect(checks).toBe(2);
  expect(errors).toEqual([]);
});

test("an incomplete or stale backup doesn't show as a recent complete one", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  let mode = 0;
  await page.route("**/*?action=status", (r) =>
    r.fulfill({
      json: {
        checkedAt: Date.now(),
        recovery: {
          complete: mode !== 0,
          photos: 3,
          entries: 1200,
          protectedCount: mode ? 3 : 2,
          failures: mode ? 0 : 1,
          capturedAt: Date.now() - (mode === 1 ? 2 : 0) * 86400000,
        },
        delivery: { subscribed: 2, pending: 1, failed: 1 },
      },
    }),
  );
  await page.locator("#sync-chip").click();
  await page.locator("#recovery-check summary").click();
  const result = page.locator("#recovery-result");
  await expect(result).toContainText("Log copied, photos pending");
  await expect(result).toContainText("1,200 entries. 2 of 3 photos copied.");
  await expect(result).toContainText("Winnie will retry");
  await expect(result).toContainText("1 alert waiting");
  await expect(result).toContainText("1 couldn’t be sent");
  mode++;
  await page.locator("#recovery-refresh").click();
  await expect(result).toContainText("No recent backup has been confirmed");
  mode++;
  await page.locator("#recovery-refresh").click();
  await expect(result).toContainText("Backup verified");
  await expect(result).toContainText("3 of 3 photos copied.");
  await expect(result).not.toContainText("No recent backup");
  expect(errors).toEqual([]);
});

async function addPicture(page) {
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    const blob = await (await fetch("/photos/winnie-wall.jpg")).blob();
    await sync.enqueue("create", "garden", {
      type: "moment",
      time: Date.now() - 6000,
      note: "A day <outside> 🐾",
    });
    await sync.addPhoto("garden", blob, null, "garden-picture");
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await page.locator("#sync-chip").click();
  await page.locator("#recovery-check summary").click();
  await page.locator("#recovery-check [data-act=family-copy]").click();
  await expect(page.locator("#copy-summary")).toContainText(
    "3 entries / 1 photo",
  );
}
test("a verified family ZIP opens with its pictures offline without any device credentials", async ({
  page,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  await addPicture(page);
  await page.locator("#copy-prepare").click();
  await expect(page.locator("#copy-save")).toBeVisible();
  const saved = page.waitForEvent("download");
  await page.locator("#copy-save").click();
  const download = await saved;
  expect(download.suggestedFilename()).toMatch(/^Winnie-.*-r\d+\.zip$/);
  const files = unzip(await readFile(await download.path()));
  expect(
    files
      .get("photos/000001.jpg")
      .equals(await readFile("public/photos/winnie-wall.jpg")),
  ).toBe(true);
  const history = files.get("history.json").toString();
  expect(history).not.toContain(shared);
  expect(history).not.toMatch(
    /token|devices|deviceId|subscription|tokenHash|calendarConnection/,
  );
  expect(JSON.parse(history).shared.events.length).toBe(3);
  await mkdir(info.outputPath("photos"), { recursive: true });
  for (const [name, data] of files)
    await writeFile(info.outputPath(name), data);
  // WebKit's offline emulator also blocks local file: navigation. Deny
  // and count every HTTP request instead, including images and fonts.
  const reader = await page.context().newPage();
  const requests = [];
  await reader.route(/^https?:/, (r) => {
    requests.push(r.request().url());
    return r.abort();
  });
  await reader.goto(pathToFileURL(info.outputPath("Winnie.html")).href);
  await expect(reader.getByRole("heading", { level: 1 })).toContainText(
    "Winnie’s log",
  );
  await expect(reader.locator("body")).toContainText("A day <outside> 🐾");
  await reader.locator("img").scrollIntoViewIfNeeded();
  await expect
    .poll(() => reader.locator("img").evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(reader.locator("script")).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("a stopped or interrupted photo download cannot publish an incomplete family copy", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await addPicture(page);
  await page.route(/action=photo&id=garden-picture/, (r) =>
    r.fulfill({ status: 503, json: { error: "offline" } }),
  );
  await page.locator("#copy-prepare").click();
  await expect(page.locator("#copy-state")).toContainText("No partial ZIP");
  await expect(page.locator("#copy-save")).not.toHaveAttribute("href", /.+/);
  await page.unroute(/action=photo&id=garden-picture/);
  let proceed;
  const held = new Promise((r) => {
    proceed = r;
  });
  await page.route(/action=photo&id=garden-picture/, async (r) => {
    await held;
    await r.continue().catch(() => {});
  });
  await page.locator("#copy-prepare").click();
  await page.locator("#copy-stop").click();
  proceed();
  await expect(page.locator("#copy-state")).toContainText("Stopped");
  await expect(page.locator("#copy-save")).not.toHaveAttribute("href", /.+/);
  await page.locator("#copy-prepare").click();
  await expect(page.locator("#copy-save")).toBeVisible();
  expect(errors).toEqual([]);
});
