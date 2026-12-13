import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve("public");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".json": "application/json",
};

// Serve an isolated in-memory API and the real app from the same local
// origin. The browser tests can take just their own server offline.
export function devHandler(api, origin) {
  return async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (url.pathname === "/.netlify/functions/api") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const response = await api(
          new Request(url, {
            method: req.method,
            headers: req.headers,
            body: ["GET", "HEAD"].includes(req.method)
              ? undefined
              : Buffer.concat(chunks),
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
