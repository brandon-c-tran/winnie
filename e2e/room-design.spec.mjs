import { test, expect } from "@playwright/test";
import { code, join } from "./helpers.mjs";

const scene = (page) =>
  page.evaluate(async () => {
    const { room, sync } = await import("/app/services.js?v=4.40");
    return {
      theme: room.theme,
      playing: room.playing,
      pose: room.dog.pose,
      outfit: room.outfit,
      count: sync.view().events.length,
      pending: sync.data.queue.length,
    };
  });

async function design(page) {
  await page.locator(".hud-name").click();
  await page.locator("#dialog [data-room-action=design]").click();
  await expect(page.locator("#room-sample")).toBeVisible();
}

test("preview rooms in both lights without changing the shared room, then keep a personal choice offline", async ({
  page,
  browser,
}, info) => {
  const shared = code(info);
  const errors = await join(page, shared);
  const partner = await browser.newContext({
    ...info.project.use,
    baseURL: info.project.use.baseURL,
  });
  try {
    const peer = await partner.newPage();
    const peerErrors = await join(peer, shared, "kim");
    const initial = await scene(page);
    await design(page);
    const sample = page.locator("#room-sample");
    const pixels = () => sample.evaluate((c) => c.toDataURL());
    const drawings = new Set();
    for (const theme of ["home", "grove", "bay", "luna"]) {
      await page.locator(`[data-scene=${theme}]`).click();
      for (const time of ["day", "night"]) {
        await page.locator(`[data-light=${time}]`).click();
        drawings.add(await pixels());
      }
      expect((await scene(page)).theme).toBe("home");
    }
    expect(drawings.size).toBe(8);
    await page.locator("#dialog-close").click();
    expect((await scene(page)).theme).toBe("home");
    await design(page);
    await page.locator("[data-scene=grove]").click();
    for (const [width, height] of [
      [568, 320],
      [951, 669],
      [669, 951],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height });
      const dialog = page.locator("#dialog");
      await expect
        .poll(() => dialog.evaluate((d) => d.scrollWidth - d.clientWidth))
        .toBeLessThan(2);
      await expect(page.locator("#room-apply")).toHaveText("Use Redwoods");
    }
    await page.context().setOffline(true);
    await expect(page.locator("#sync-status")).toHaveText("Offline");
    await page.locator("#room-apply").click();
    await expect(page.locator("#dialog")).not.toBeVisible();
    expect(await scene(page)).toMatchObject({
      theme: "grove",
      count: initial.count,
      pending: 0,
    });
    await page.context().setOffline(false);
    // Reconnect triggers a snapshot read. Let it finish before a reload
    // cancels the request in WebKit, and verify the local choice survived.
    await expect(page.locator("#sync-status")).toHaveText("Up to date");
    expect((await scene(page)).theme).toBe("grove");
    await page.reload();
    await expect(page.locator("#today-view")).toBeVisible();
    await expect
      .poll(() => scene(page))
      .toMatchObject({ theme: "grove", count: initial.count, pending: 0 });
    expect(await scene(peer)).toMatchObject({
      theme: "home",
      count: initial.count,
    });
    await design(page);
    await page.locator("[data-scene=home]").click();
    await page.locator("#room-apply").click();
    expect((await scene(page)).theme).toBe("home");
    expect([...errors, ...peerErrors]).toEqual([]);
  } finally {
    await partner.close();
  }
});

test("a real caterpillar tap yields to a saved log, a timer and reduced motion", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const errors = await join(page, code(info));
  await expect(page.locator("#connect-form [type=submit]")).toBeEnabled();
  await page.evaluate(async () => {
    localStorage.setItem("winnie:auto-place", "off");
    await document.fonts.ready;
  });
  const { count } = await scene(page);
  // Finger down on Winnie. His moving sprite uncovers the door before
  // finger up. This is still a pat, never the start of a walk.
  await page.evaluate(async () => {
    const { room } = await import("/app/services.js?v=4.40");
    const canvas = document.getElementById("room");
    const rect = canvas.getBoundingClientRect();
    const door = room.layout.door;
    const scale = rect.height / 112;
    const point = {
      clientX: rect.left + (door.x + 12) * scale,
      clientY: rect.top + 67 * scale,
    };
    room.place(door.x - 20);
    canvas.dispatchEvent(new PointerEvent("pointerdown", point));
    room.place(5);
    canvas.dispatchEvent(new MouseEvent("click", point));
  });
  await expect(page.locator("#dialog")).not.toBeVisible();
  expect(await scene(page)).toMatchObject({ count, pending: 0 });
  const start = async () => {
    const canvas = page.locator("#room");
    const point = await canvas.evaluate((c) => ({
      x: (25 * c.clientHeight) / 112,
      y: (94 * c.clientHeight) / 112,
    }));
    await canvas.click({ position: point });
    await expect.poll(() => scene(page)).toMatchObject({ playing: true });
  };
  await start();
  await expect
    .poll(() => scene(page), { intervals: [50] })
    .toMatchObject({ pose: "jump", count });
  await page.locator("#care-actions [data-log=pee]").click();
  await expect(page.locator("#toast-text")).toContainText("Pee logged");
  await expect
    .poll(() => scene(page))
    .toMatchObject({ playing: false, count: count + 1, outfit: "harness" });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await start();
  await page.evaluate(async () => {
    const { room } = await import("/app/services.js?v=4.40");
    room.set({ sleep: "nap" }, { instant: true });
  });
  expect(await scene(page)).toMatchObject({
    playing: false,
    pose: "sleep",
    count: count + 1,
    outfit: "bandanna",
  });
  await page.evaluate(async () =>
    (await import("/app/services.js?v=4.40")).room.set(
      { sleep: null },
      { instant: true },
    ),
  );
  await start();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(() => scene(page))
    .toMatchObject({ playing: false, pose: "sit", count: count + 1 });
  await page.locator(".hud-name").click();
  await page.locator("#dialog [data-room-action=fetch]").click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  expect(await scene(page)).toMatchObject({
    playing: false,
    pose: "bow",
    count: count + 1,
  });
  expect(errors).toEqual([]);
});
