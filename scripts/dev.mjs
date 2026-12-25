import http from "node:http";
import fs from "node:fs/promises";
import { devHandler } from "./dev-handler.mjs";
import { createHandler } from "../netlify/lib/api.mjs";
import { MemoryStore } from "../tests/store.mjs";
import { smallLog, largeLog } from "./dev-seed.mjs";
const port = Number(process.env.WINNIE_DEV_PORT || 4173);
const stores = {
  main: new MemoryStore(),
  legacy: new MemoryStore(),
  photos: new MemoryStore(),
  backup: new MemoryStore(),
};
const useLargeSeed =
  process.env.WINNIE_DEV_SEED === "large" || process.argv.includes("--large");
await stores.legacy.setJSON(
  "winnie-local-demo",
  process.env.WINNIE_DEV_SNAPSHOT
    ? JSON.parse(await fs.readFile(process.env.WINNIE_DEV_SNAPSHOT, "utf8"))
    : useLargeSeed
      ? largeLog()
      : smallLog(),
);
if (process.argv.includes("--showcase") && !process.env.WINNIE_DEV_SNAPSHOT) {
  const { seedShowcase } = await import("./showcase.mjs");
  await seedShowcase(stores);
}
// Browser tests get a fresh, isolated log for any code that starts with winnie-e2e-.
const legacyGet = stores.legacy.get.bind(stores.legacy);
stores.legacy.get = async (key, options) =>
  (await legacyGet(key, options)) ??
  (String(key).startsWith("winnie-e2e-")
    ? key.endsWith("-large")
      ? largeLog()
      : smallLog()
    : null);
const api = createHandler(() => stores, {
  runDispatch: async () => {},
  ...(process.env.WINNIE_DEV_CALENDAR
    ? {
        calendarFetch: async () =>
          new Response(
            await fs.readFile(process.env.WINNIE_DEV_CALENDAR, "utf8"),
          ),
      }
    : {}),
  // Explicit local test fixture only. Never loaded by a Netlify function or production build.
  ...(process.env.WINNIE_DEV_PHOTO_AI === "fixture"
    ? {
        photoAIKey: "local-test-only",
        photoAIFetch: async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      description:
                        "Fixture observation: a dog resting in a pink bed.",
                      concepts: ["pink bed", "sleeping"],
                    }),
                  },
                },
              ],
              usage: { prompt_tokens: 120, completion_tokens: 30 },
            }),
          ),
      }
    : {}),
});
http
  .createServer(devHandler(api, `http://localhost:${port}`))
  .listen(port, "127.0.0.1", () =>
    console.log(
      `Winnie local preview: http://localhost:${port} · shared code: winnie-local-demo · isolated memory store`,
    ),
  );
