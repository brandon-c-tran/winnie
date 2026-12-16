import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const root = new URL("../public/", import.meta.url);
const script = readFileSync(new URL("sw.js", root), "utf8");

const { SHELL, CACHE } = runInNewContext(script + "\n;({SHELL,CACHE})", {
  self: { addEventListener() {} },
});
const origin = "https://winnie.test";
const local = (url) => new URL(url.pathname.slice(1) || "index.html", root);

test("the installed shell contains the exact offline module graph and assets", () => {
  const files = new Set(SHELL);
  assert.equal(files.size, SHELL.length);
  assert.ok(files.has("/index.html"));
  for (const path of files) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    assert.doesNotMatch(path, /\.netlify|[?&](?!v=)/);
    const data = readFileSync(local(url));
    assert.ok(data.length, path);
    if (path.startsWith("/vendor/")) continue; // prebuilt libraries, optional Leaflet controls unused
    if (
      !/\.(html|js|css|json)$/.test(url.pathname) ||
      url.pathname.startsWith("/geo/")
    )
      continue;
    const body = data.toString("utf8");
    const need = (spec) => {
      const asset = new URL(spec, url);
      if (asset.origin !== origin || spec.startsWith("#")) return;
      const key = asset.pathname + asset.search;
      assert.ok(files.has(key), `Missing ${key} referenced by ${path}`);
    };
    if (url.pathname.endsWith(".html")) {
      for (const [, spec] of body.matchAll(/\b(?:src|href)=["']([^"']+)["']/g))
        need(spec);
    } else if (url.pathname.endsWith(".js")) {
      for (const [, spec] of body.matchAll(
        /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([./][^"']+)["']/g,
      ))
        need(spec);
      for (const [, spec] of body.matchAll(
        /["'](\/(?:photos|geo|fonts|icons)\/[\w.-]+)["']/g,
      ))
        need(spec);
    } else if (url.pathname.endsWith(".css")) {
      for (const [, spec] of body.matchAll(
        /url\(\s*["']?([^'")\s]+)["']?\s*\)/g,
      ))
        need(spec);
    } else if (url.pathname === "/manifest.json") {
      for (const icon of JSON.parse(body).icons) need(icon.src);
    }
  }
});

test("offline navigation uses the active version and never caches household responses", async () => {
  const results = [];
  const hooks = {};
  runInNewContext(script, {
    self: {
      location: { origin },
      addEventListener: (type, fn) => (hooks[type] = fn),
    },
    caches: {
      match: async (key, options) => {
        assert.equal(options?.cacheName, CACHE);
        results.push(key);
        return "installed";
      },
    },
    URL,
    fetch: () => {
      throw Error("The next version is only partly downloaded");
    },
  });
  const handle = (path, mode, method = "GET") => {
    let reply;
    hooks.fetch({
      request: { url: new URL(path, origin).href, mode, method },
      respondWith: (p) => (reply = p),
    });
    return reply;
  };
  assert.equal(await handle("/?event=private-id", "navigate"), "installed");
  assert.equal(
    handle("/.netlify/functions/api?action=photo", "cors"),
    undefined,
  );
  assert.equal(
    handle("/.netlify/functions/api?action=command", "cors", "POST"),
    undefined,
  );
  assert.equal(handle("https://external.test/", "cors"), undefined);
  assert.deepEqual(results, ["/index.html"]);
});
