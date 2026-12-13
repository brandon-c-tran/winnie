import { createServer } from "node:http";
import { createHandler } from "../netlify/lib/api.mjs";
import { devHandler } from "../scripts/dev-handler.mjs";
import { smallLog } from "../scripts/dev-seed.mjs";
import { MemoryStore } from "../tests/store.mjs";
import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

const records = (page) =>
  page.evaluate(async () => {
    const { facts } = await import("/app/services.js?v=4.35");
    return facts()
      .filter((e) => e.type === "poop")
      .map((e) => ({
        id: e.id,
        time: e.time,
        person: e.loggedBy,
        photos: e.photos.map((p) => p.id),
        tags: e.tags,
      }));
  });
const decoded = async (page) => {
  const image = page.locator("#timeline .record-photo img");
  await expect(image).toHaveCount(1);
  await image.scrollIntoViewIfNeeded();
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((img) => img.complete && img.naturalWidth > 0))
    .toBe(true);
};

// WebKit's offline emulation can also block local file reads and service
// worker navigation. Isolate just the test phone's origin so the worker
// can answer requests even when the entire local server is unavailable.
async function phoneConnection(shared) {
  const stores = {
    main: new MemoryStore(),
    legacy: new MemoryStore(),
    backup: new MemoryStore(),
    photos: new MemoryStore(),
  };
  await stores.legacy.setJSON(shared, smallLog());
  const api = createHandler(() => stores, { runDispatch: async () => {} });
  const channel = { connected: true, failures: 0 };
  let handle;
  const server = createServer((req, res) => {
    if (!channel.connected) {
      channel.failures++;
      res.writeHead(503, { "cache-control": "no-store" }).end("No connection");
      return;
    }
    return handle(req, res);
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  channel.baseURL = "http://127.0.0.1:" + server.address().port;
  handle = devHandler(api, channel.baseURL);
  channel.close = () => {
    server.close();
    server.closeAllConnections();
  };
  return channel;
}

test("a pending care photo survives two disconnected restarts and reaches the other phone once", async ({
  browser,
}, info) => {
  const shared = code(info);
  const channel = await phoneConnection(shared);
  const options = { ...info.project.use, baseURL: channel.baseURL };
  let kim, brandon;
  try {
    kim = await browser.newContext(options);
    let page = await kim.newPage();
    const errors = await join(page, shared, "kim");
    await page.evaluate(() => localStorage.setItem("winnie:auto-place", "off"));
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
    await expect(page.locator("#sync-status")).toHaveText("Up to date");

    channel.connected = false;
    await page.locator("#care-actions [data-log=poop]").tap();
    await page.locator("#dialog [data-quality=firm]").tap();
    await expect(page.locator("#dialog [data-quality=firm]")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.locator("#dialog [data-photo-camera]").tap();
    await page
      .locator("#camera-input")
      .setInputFiles("public/photos/winnie-wall.jpg");
    await expect(page.locator("#dialog-title")).toHaveText("Photo saved");
    await page.locator("#dialog-close").click();
    await expect(page.locator("#sync-status")).toContainText("not sent");
    const local = await records(page);
    expect(local).toEqual([
      {
        id: expect.any(String),
        time: expect.any(Number),
        person: "kim",
        photos: [expect.any(String)],
        tags: ["firm"],
      },
    ]);
    await decoded(page);

    expect(channel.failures).toBeGreaterThan(0);
    for (let i = 0; i < 2; i++) {
      if (i === 0) await page.reload();
      else {
        await page.close();
        page = await kim.newPage();
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto("/");
      }
      await expect(page.locator("#today-view")).toBeVisible();
      await expect(page.locator("#sync-status")).toContainText("not sent");
      expect(await records(page)).toEqual(local);
      await decoded(page);
    }

    channel.connected = true;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("#sync-status")).toHaveText("Up to date", {
      timeout: 12000,
    });
    expect(await records(page)).toEqual(local);

    brandon = await browser.newPage(options);
    const peer = await join(brandon, shared, "brandon");
    await expect(brandon.locator("#sync-status")).toHaveText("Up to date");
    expect(await records(brandon)).toEqual(local);
    await decoded(brandon);

    expect(peer).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    channel.close();
    await Promise.all([kim?.close(), brandon?.close()]);
  }
});
