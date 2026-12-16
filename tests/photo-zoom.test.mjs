import test from "node:test";
import assert from "node:assert/strict";
import { bounds, fit, placement, focusAt } from "../public/photo-zoom.js";

test("fit shows the full photo and waits for a measured frame", () => {
  assert.equal(bounds(0, 450, 900, 1000), null);
  assert.equal(bounds(550, 700, 0, 0), null);
  assert.deepEqual(bounds(300, 600, 600, 800), {
    width: 300,
    height: 600,
    w: 300,
    h: 400,
  });
  assert.deepEqual(placement(fit(), bounds(800, 360, 600, 800)), {
    left: 0,
    top: 0,
    scale: 1,
  });
});
test("a pinch follows the midpoint, including a two-finger move", () => {
  const box = bounds(400, 400, 900, 900);
  const view = focusAt(fit(), box, 2, { x: 70, y: 30 }, { x: 100, y: 70 });
  assert.deepEqual(placement(view, box), { left: -40, top: 10, scale: 2 });
  const moved = focusAt(view, box, 2, { x: 0, y: 0 }, { x: 41, y: 15 });
  assert.deepEqual(placement(moved, box), { left: 1, top: 25, scale: 2 });
  assert.deepEqual(focusAt(moved, box, 0.4), fit());
});
test("pan stops at each edge, across a rotation and a return to fit", () => {
  const box = bounds(320, 568, 1280, 720);
  const edge = focusAt(fit(), box, 7, { x: 0, y: 0 }, { x: 8000, y: -5000 });
  const placed = placement(edge, box);
  assert.equal(placed.left, 640);
  assert.equal(placed.scale, 5);
  assert.ok(Math.abs(placed.top + 166) < 1e-8);
  const turn = placement(edge, bounds(568, 320, 1280, 720));
  assert.equal(turn.left, 1136);
  assert.ok(turn.top < 0 && turn.top >= -640);
  const wide = bounds(800, 400, 300, 800);
  assert.equal(placement(edge, wide).left, 0);
  assert.deepEqual(focusAt(edge, wide, 1), fit());
});
