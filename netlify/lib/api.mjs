import {
  assert,
  Fault,
  hash,
  stable,
  snapshot,
  authenticate,
  applyCommand,
  transact,
  validId,
} from "./core.mjs";
import { admitConnection } from "./connections.mjs";
import { createPollCache } from "./household.mjs";
import { syncResponse } from "./sync-response.mjs";
import { currentStream } from "./changes.mjs";
import { pushKeys, dispatch } from "./push.mjs";
import { pair, join, createInvite, subscribe, revoke } from "./devices.mjs";
import { calendarAction } from "./calendar.mjs";
import { photoAIAction, publicPhotoAI, runPhotoAI } from "./photo-ai.mjs";
import { json, body, failure } from "./http.mjs";
import { protectPhoto, verifiedJSON } from "./backup.mjs";
import { readPhoto, savePhoto } from "./photos.mjs";
import { householdStatus } from "./status.mjs";

export { json };

export { normalizeJoinCode } from "./devices.mjs";

export function createHandler(
  getStores,
  {
    runDispatch = dispatch,
    calendarFetch = fetch,
    photoAIFetch = fetch,
    photoAIKey = process.env.OPENAI_API_KEY,
  } = {},
) {
  const polls = createPollCache();
  return async (req, context) => {
    try {
      const url = new URL(req.url),
        action = url.searchParams.get("action") || "snapshot";
      assert(
        !req.headers.get("origin") || req.headers.get("origin") === url.origin,
        "This request must come from Winnie.",
        403,
      );
      const stores = getStores(req);
      const { main, photos, backup } = stores;
      if ((action === "pair" || action === "join") && req.method === "POST") {
        await admitConnection(main, context);
        const input = await body(req, 6000);
        const { doc, session } =
          action === "pair"
            ? await pair(
                stores,
                input,
                url.hostname !== "winniecavapoo.netlify.app",
              )
            : await join(main, input);
        return syncResponse(req, doc, { extra: session });
      }
      const home = req.headers.get("X-Winnie-Home");
      assert(
        home && /^[a-f0-9]{64}$/.test(home),
        "Reconnect to your shared log.",
        401,
      );
      const key = `home/${home}`,
        token = /^Bearer ([a-zA-Z0-9_-]{1,100}\.[a-zA-Z0-9_-]{40,100})$/i.exec(
          req.headers.get("Authorization"),
        )?.[1];
      assert(token, "Please reconnect this device.", 401);
      const cursor = {
        base: Number(url.searchParams.get("revision")),
        stream: url.searchParams.get("stream"),
      };
      const reading = action === "snapshot" && req.method === "GET";
      if (
        reading &&
        (await polls.unchanged(main, url.origin, key, token, cursor))
      )
        return json({ unchanged: true, revision: cursor.base });
      const row = await main.getWithMetadata(key, { type: "json" });
      const doc = row?.data;
      assert(doc, "Shared log not found.", 404);
      const device = authenticate(doc, token);
      if (action === "snapshot-page" && req.method === "GET")
        return syncResponse(req, doc, { page: url.searchParams });
      if (action === "status" && req.method === "GET")
        return json(await householdStatus(doc, backup, home));
      if (action === "photo-ai" && req.method === "GET")
        return json({ configured: !!photoAIKey, ...publicPhotoAI(doc) });
      if (action === "photo-ai" && req.method === "POST") {
        const input = await body(req, 5000);
        assert(
          input && typeof input === "object" && !Array.isArray(input),
          "Invalid photo request.",
        );
        if (input.action === "run") {
          await runPhotoAI(main, photos, key, {
            apiKey: photoAIKey,
            fetcher: photoAIFetch,
          });
          const latest = await main.get(key, { type: "json" });
          authenticate(latest, token);
          return json({ configured: !!photoAIKey, ...publicPhotoAI(latest) });
        }
        return json({
          configured: !!photoAIKey,
          ...(await photoAIAction({
            action: input.action,
            input,
            main,
            key,
            token,
            apiKey: photoAIKey,
          })),
        });
      }
      if (
        [
          "calendar-connect",
          "calendar-refresh",
          "calendar-disconnect",
          "calendar-confirm",
        ].includes(action)
      ) {
        assert(req.method === "POST", "Use POST for calendar changes.", 405);
        const input = await body(req, 3000);
        assert(
          input && typeof input === "object" && !Array.isArray(input),
          "Invalid calendar request.",
        );
        return json(
          await calendarAction({
            action,
            input,
            main,
            key,
            token,
            fetcher: calendarFetch,
            present:
              req.headers.get("X-Winnie-Sync") === "pages-v1"
                ? ({ revision }) => ({ revision })
                : snapshot,
          }),
        );
      }
      if (reading) {
        polls.remember(url.origin, key, token, doc, row.etag);
        if (
          cursor.base === doc.revision &&
          (!cursor.stream || cursor.stream === currentStream(doc))
        )
          return json({ unchanged: true, revision: doc.revision });
        return syncResponse(req, doc, { cursor });
      }
      if (action === "history-import" && req.method === "POST") {
        const input = await body(req, 2000000);
        assert(
          typeof input.archiveSha256 === "string" &&
            /^[a-f0-9]{64}$/.test(input.archiveSha256),
          "Back up history before importing.",
        );
        const archived = await backup.get(
          `device/${home}/${device.id}/${input.archiveSha256}`,
          { type: "json" },
        );
        assert(
          archived && hash(stable(archived)) === input.archiveSha256,
          "The history backup could not be verified.",
          409,
        );
        assert(
          Array.isArray(input.commands) &&
            input.commands.length > 0 &&
            input.commands.length <= 100,
          "Import up to 100 entries at a time.",
        );
        assert(
          input.commands.every(
            (c) =>
              ["recover", "edit"].includes(c?.kind) &&
              c.payload?.historical === true,
          ),
          "Only historical entries belong in this import.",
        );
        const result = await transact(
          main,
          key,
          (d) => {
            const actor = authenticate(d, token);
            const receipts = input.commands.map(
              (c) => applyCommand(d, c, actor).receipt,
            );
            return { receipts };
          },
          12,
          row,
        );
        return json({
          revision: result.doc.revision,
          receipts: result.receipts,
        });
      }
      if (action === "command" && req.method === "POST") {
        const command = await body(req, 2000000);
        // A retry after a lost acknowledgement needs only its receipt. The
        // transaction still authenticates and compares both device and payload.
        if (
          command.kind === "attach" &&
          !(
            validId(command.operationId) &&
            Object.hasOwn(doc.receipts, command.operationId)
          )
        ) {
          assert(validId(command.payload?.photoId), "Invalid photo.");
          assert(
            await photos.getMetadata(`${home}/${command.payload.photoId}`),
            "Your photo is still uploading. Retry shortly.",
            409,
          );
        }
        const result = await transact(
          main,
          key,
          (d) => applyCommand(d, command, authenticate(d, token)),
          12,
          row,
        );
        // The intent is durable before returning. A slow push service must
        // not make a saved care action look like an unsuccessful write.
        const tasks = [];
        if (
          Object.values(result.doc.jobs).some(
            (job) => job.status === "pending" && job.nextAt <= Date.now(),
          )
        )
          tasks.push(() => runDispatch(main, key, { limit: 3 }));
        if (command.kind === "attach" && backup)
          tasks.push(() =>
            protectPhoto({ photos, backup }, home, command.payload.photoId),
          );
        if (tasks.length) {
          const work = Promise.allSettled(
            tasks.map((task) => Promise.resolve().then(task)),
          );
          if (context?.waitUntil) context.waitUntil(work);
          else await work;
        }
        polls.remember(url.origin, key, token, result.doc, result.etag);
        return syncResponse(req, result.doc, {
          cursor,
          extra: { receipt: result.receipt },
        });
      }
      if (action === "photo" && req.method === "PUT")
        return await savePhoto(
          req,
          stores,
          home,
          url.searchParams.get("id"),
          device,
          doc,
        );
      if (action === "photo" && req.method === "GET")
        return await readPhoto(
          photos,
          home,
          url.searchParams.get("id"),
          doc,
          backup,
        );
      if (action === "archive" && req.method === "POST") {
        const raw = await body(req, 4000000);
        assert(Array.isArray(raw.events), "Invalid device history.");
        const digest = hash(stable(raw));
        await verifiedJSON(
          backup,
          `device/${home}/${device.id}/${digest}`,
          raw,
        );
        return json({
          archived: true,
          sha256: digest,
          count: raw.events.length,
        });
      }
      if (action === "push-key" && req.method === "GET")
        return json({ publicKey: (await pushKeys(main)).publicKey });
      if (action === "subscription" && req.method === "POST")
        return json(
          await subscribe(main, key, token, row, await body(req, 6000)),
        );
      if (action === "revoke" && req.method === "POST")
        return json(await revoke(main, key, token, row, await body(req)));
      if (action === "invite" && req.method === "POST")
        return json(await createInvite(main, home, device));
      if (action === "export" && req.method === "GET")
        return json({ ...snapshot(doc), exportedAt: new Date().toISOString() });
      throw new Fault(405, "This action is not supported.");
    } catch (err) {
      return failure(err);
    }
  };
}
