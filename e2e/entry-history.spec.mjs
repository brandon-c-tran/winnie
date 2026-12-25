import { test, expect } from "@playwright/test";
import { code, join, toast, goTimeline } from "./helpers.mjs";

test("Previous follows care times, Compare follows pictures, and both keep the right log on return", async ({
  page,
}, info) => {
  const errors = await join(page, code(info));
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    const photo = await (await fetch("/photos/winnie-wall.jpg")).blob();
    sync.photo = async () => photo;
    const start = Date.now() - 10000;
    await sync.change((d) => {
      d.snapshot.events = ["now", "plain", "meal", "first", "old"].map(
        (id, i) => ({
          id,
          who: "us",
          loggedBy: i ? "kim" : "brandon",
          time: start - i * 4500000,
          type: id === "meal" ? "meal" : "poop",
          time_precision: "exact",
          note: id,
          photos: id === "plain" ? [] : [{ id: "picture-" + id }],
        }),
      );
    });
  });
  await goTimeline(page);
  await page.locator("#history-type").selectOption("poop");
  await page.locator("#story-items .feed-entry .entry").first().click();
  const previous = page.locator('[data-neighbor="plain"]');
  await expect(previous).toContainText("1h 15m earlier");
  await previous.click();
  await expect(page.locator(".detail-notes")).toHaveText("plain");
  await expect(page.locator("[data-compare-log]")).toHaveCount(0);
  await page.locator("[data-replay-log]").click();
  await expect(page.locator("#day-replay")).toBeVisible();
  await page.locator("#replay-close").click();
  await page.locator('[data-neighbor="now"]').click();
  await page.locator("[data-compare-log]").click();
  const pair = page.locator(".comparing .detail-photo");
  await expect(pair.first()).toHaveAttribute("data-photo", "picture-now");
  await expect(pair.last()).toHaveAttribute("data-photo", "picture-first");
  await expect(page.locator("#print-choose option")).toHaveCount(2);
  for (const [width, height] of [
    [951, 669],
    [669, 951],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const [a, b] = await pair.evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect()),
        );
        const picker = await page.locator("#print-choose").boundingBox();
        if (!picker) return false;
        return width > height
          ? a.right < width / 2 && b.left > width / 2 && picker.x > width / 2
          : a.bottom < height / 2 &&
              b.top > height / 2 &&
              picker.y > height / 2;
      })
      .toBe(true);
  }
  await page.locator("#print-next").click();
  await expect(pair.last()).toHaveAttribute("data-photo", "picture-old");
  await page.locator(".comparing .print-entry").last().click();
  await expect(page.locator(".detail-notes")).toHaveText("old");
  await page.locator(".entry-return").click();
  await expect(pair.last()).toHaveAttribute("data-photo", "picture-old");
  await page.locator("#print-compare").click();
  await expect(page.locator(".detail-notes")).toHaveText("now");
  await page.locator("[data-compare-log]").click();
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    await sync.change((d) => {
      d.snapshot.events.find((e) => e.id === "first").tags = ["soft"];
    });
  });
  await expect(page.locator(".comparing .print-quality")).toHaveText("Soft");
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    await sync.change((d) => {
      d.snapshot.events.find((e) => e.id === "now").photos = [{ id: "new" }];
    });
  });
  await expect(page.locator("#dialog-title")).toHaveText("Comparison changed");
  await expect(pair).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a single quick camera save offers the last comparable photo on a narrow phone", async ({
  page,
}, info) => {
  const errors = await join(page, code(info), "kim");
  await page.evaluate(async () => {
    const { sync } = await import("/app/services.js?v=4.40");
    const photo = await (await fetch("/photos/winnie-wall.jpg")).blob();
    await sync.enqueue("create", "before", {
      type: "poop",
      time: Date.now() - 86400000,
      who: "us",
    });
    await sync.addPhoto("before", photo);
  });
  await expect(page.locator("#sync-status")).toHaveText("Up to date");
  await page.locator("#settings").click();
  await page.getByRole("switch", { name: "Open camera on Poop" }).click();
  await page.locator("#dialog-close").click();
  await page.setViewportSize({ width: 320, height: 568 });
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.locator('#care-actions [data-log="poop"]').click(),
  ]);
  await picker.setFiles("public/photos/winnie-wall.jpg");
  await expect(toast(page)).toContainText("Poop and photo saved");
  const action = page
    .locator("#toast-actions")
    .getByRole("button", { name: "Compare" });
  await expect(action).toBeInViewport({ ratio: 0.99 });
  await action.click();
  await expect(page.locator(".comparing .detail-photo")).toHaveCount(2);
  await page.setViewportSize({ width: 720, height: 540 });
  await expect(page.locator(".comparing .print-entry").last()).toHaveAttribute(
    "data-source-entry",
    "before",
  );
  await page.locator("#print-compare").click();
  await expect(page.locator("#dialog")).toBeHidden();
  expect(
    await page.evaluate(async () => {
      const { sync } = await import("/app/services.js?v=4.40");
      return sync
        .view()
        .events.filter((e) => e.type === "poop")
        .map((e) => e.photos.length);
    }),
  ).toEqual([1, 1]);
  expect(errors).toEqual([]);
});
