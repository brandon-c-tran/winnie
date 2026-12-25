import { getStore } from "@netlify/blobs";

// Blobs 11.0.3 can report conditional 5xx writes as modified:true.
// Guard the transport before the SDK interprets the response (also tested through the actual SDK).
export function checkedFetch(fetcher = globalThis.fetch) {
  return async (url, options) => {
    const res = await fetcher(url, options);
    const method = (options?.method || "GET").toUpperCase();
    const write = method === "PUT";
    const missing = res.status === 404 && ["GET", "HEAD"].includes(method);
    const conflict = res.status === 412 && write;
    if (!res.ok && !conflict && !missing)
      throw new Error(`Storage request failed (${res.status}).`);
    if (write && res.ok && !res.headers.get("etag"))
      throw new Error("Storage write did not return an ETag.");
    return res;
  };
}
export function storeSuffix(req, env = process.env) {
  const hostname = req && new URL(req.url).hostname;
  const preview = hostname
    ? hostname !== "winniecavapoo.netlify.app"
    : env.CONTEXT && env.CONTEXT !== "production";
  if (!preview) return "";
  // Functions can run without the build's DEPLOY_ID. Keep each pull request's
  // sample log and device allowance separate even in that runtime.
  const pr = /^deploy-preview-(\d+)--winniecavapoo\.netlify\.app$/.exec(
    hostname,
  );
  return `-${env.DEPLOY_ID || (pr ? `pr-${pr[1]}` : "local")}`;
}
export function stores(req) {
  const suffix = storeSuffix(req);
  const open = (name) =>
    getStore({
      name: name + suffix,
      consistency: "strong",
      fetch: checkedFetch(),
    });
  return {
    main: open("winnie-v4"),
    legacy: open("winnie"),
    photos: open("winnie-photos"),
    backup: open("winnie-backups"),
  };
}
