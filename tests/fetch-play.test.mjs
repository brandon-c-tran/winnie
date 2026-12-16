import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchFrame, playLength, toyRest } from "../public/fetch-play.js";
import { roomName, rooms } from "../public/room-art.js";
import { FRAMES } from "../public/room.js";

test("every room width has a continuous arc, catch, carry and return", () => {
  for (let w = 190; w <= 262; w++) {
    const home = Math.round(w / 2) - 32;
    for (const start of [4, home, w - 60]) {
      const frames = Array.from({ length: playLength + 1 }, (_, i) =>
        fetchFrame(i, start, home),
      );
      assert.equal(frames[0].dog.x, start);
      assert.equal(frames[0].toy, toyRest);
      assert.equal(frames.at(-1).dog.x, home);
      assert.equal(frames.at(-1).dog.bob, 0);
      assert.equal(frames.at(-1).toy, toyRest);
      for (const { dog, toy } of frames) {
        assert.ok(dog.x >= 4 && dog.x <= w - 60);
        assert.ok(FRAMES[dog.pose]);
        assert.ok(toy.x >= 8 && toy.x <= w - 8 && toy.y >= 32 && toy.y <= 94);
      }
      assert.equal(frames[31].toy.y, 94);
      assert.ok(frames[32].toy.y < 94);
      const catchFrame = frames.findIndex((f) => f.toy.held);
      assert.equal(catchFrame, 42);
      const { toy, dog } = frames[catchFrame];
      assert.equal(dog.pose, "jump");
      assert.equal(toy.x, dog.x + 46);
      assert.ok(Math.abs(toy.x - frames[41].toy.x) < 4);
      assert.ok(Math.abs(toy.y - frames[41].toy.y) < 3);
      for (const f of frames.slice(57, 90)) {
        assert.equal(f.dog.face, -1);
        assert.equal(f.toy.x, f.dog.x + 12);
      }
    }
  }
});
test("unrecognized room preferences fall back to the original room", () => {
  assert.equal(roomName("__proto__"), "home");
  assert.equal(roomName(null), "home");
  for (const { id } of rooms) assert.equal(roomName(id), id);
});
