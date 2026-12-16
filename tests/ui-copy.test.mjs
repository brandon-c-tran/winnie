import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Check only app-authored copy. Household names, food names, notes and
// imported data can contain any punctuation and must remain untouched.
test("Winnie presents details without bullet separators", () => {
  const separators = /[·•∙⋅‧]|&(?:middot|bull|#183|#8226|#xb7|#x2022);|\\u(?:00b7|2022)/i;
  const files = ["netlify/lib/push.mjs"];
  for (const dir of ["public", "public/app"]) {
    for (const name of readdirSync(dir)) {
      if (/\.(?:js|html|css)$/.test(name)) files.push(join(dir, name));
    }
  }
  const issues = [];
  for (const file of files) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (separators.test(line)) issues.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(issues, [], "Give each detail its own field in " + issues.join(", "));
});
