import fs from "node:fs/promises";
import path from "node:path";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";

// Exercise the same document policy in the browser suite as on Netlify.
const config = readFileSync(
  new URL("../netlify.toml", import.meta.url),
  "utf8",
);
const headers = Object.fromEntries(
  [
    ...config.matchAll(
      /^\s*(Content-Security-Policy|Permissions-Policy|X-Content-Type-Options|Referrer-Policy|X-Frame-Options) = "([^"]+)"/gm,
    ),
  ].map(([, name, value]) => [name, value]),
);

const root = path.resolve("public");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".json": "application/json",
};

// Serve an isolated in-memory API and the real app from the same local
// origin. The browser tests can take just their own server offline.
export function devHandler(api, origin) {
  return async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (url.pathname === "/.netlify/functions/api") {
        const response = await api(
          new Request(url, {
            method: req.method,
            headers: req.headers,
            ...(["GET", "HEAD"].includes(req.method)
              ? {}
              : { body: Readable.toWeb(req), duplex: "half" }),
          }),
        );
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      const resource =
        url.pathname === "/.netlify/images"
          ? url.searchParams.get("url")
          : url.pathname === "/"
            ? "/index.html"
            : url.pathname;
      const file = path.resolve(root, "." + decodeURIComponent(resource));
      if (!file.startsWith(root + path.sep))
        throw new Error("Outside public directory");
      const data = await fs.readFile(file);
      res.writeHead(200, {
        ...headers,
        "Content-Type": mime[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  };
}
