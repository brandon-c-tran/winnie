# Operating Winnie 4.40

## One household and two caregivers

The private `winnie-v4` household remains the source of truth. One conditional write commits the care change, its device-bound receipt, the notification intent and the change journal together. A competing writer reloads, authenticates again and rechecks the expected revision. The client can retry the same operation after a lost acknowledgement. Reusing that identity for a different action or device fails. The [Blobs adapter](../netlify/lib/store.mjs) requires successful write status and an ETag. It requests [strongly consistent reads](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).

Existing installations can continue using protocol 4. No data move, new service, environment variable or device reset is needed. The [original migration and release procedure](release-v3.md) still applies. Never replace a household with a seed.

- **Synchronization.** Upgraded phones send their revision and stream. A bounded journal retains changed identifiers and section names for at most 128 writes and 512 identifiers. Deleted rows travel as tombstones. An unknown stream, old cursor or gap sends a full snapshot. A warm poll may reuse an authentication decision only for the same token, home, origin, revision, stream and current strong storage ETag.
- **Large reads.** Phones opt in with `X-Winnie-Sync: pages-v1`. Views above 512 Ki UTF-16 code units use authenticated pages. A concurrent public change restarts the download. The phone verifies the complete SHA-256 before saving. IndexedDB commits the new view and removes an acknowledged action together. A failed download or local write keeps the old copy and pending work.
- **Boundaries.** Enrollment accepts 20 attempts per five minutes per rotating bucket. Legacy reads have a separate 90 per minute allowance. The counters use the platform client address and store the slot and count only. Buckets can be shared. Respect `Retry-After`. Ordinary care actions never enter those limits. A short invite works once for 15 minutes. Revoking its issuer prevents a new registration. Removing a device stops its future API access and outstanding deliveries. A device may still hold its previous offline copy.
- **Delivery.** A push worker leases one job for a minute. Delivery expires after 24 hours or ten attempts. Pending work remains in storage across interruptions. Terminal jobs can be removed after 14 days on a later write. Receipts and tombstones remain. A late reply cannot clear a new subscription. Provider acceptance cannot prove that a phone displayed the message.
- **Cost.** A small wire response saves download and device work. The server still reads and rewrites a whole household on an actual commit. Photographs live separately. Track document size, contention, backup duration and delivery lag as the log grows. Reassess the storage model before expanding to many households.

## Scheduled work and recovery

The [scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/) use UTC. Notifications run every minute, enabled photo review every five minutes, and connected calendars hourly at minute 15. The daily backup runs at 08:00 UTC. Household metadata skips idle work. A failed household is isolated and errors are reported without records, secrets or endpoints.

The API also starts prompt delivery and photo protection after the write using [Netlify’s background work hook](https://docs.netlify.com/build/functions/api/#waituntil). The scheduled paths cover interruption. A photo is copied only after attachment. A missing or damaged original can be read from a verified copy only while that photo is attached to a live entry and the current device is authorized.

The [daily checkpoint](../netlify/lib/backup.mjs) verifies an immutable household copy before checking media, including recoverable deleted entries. It reuses verified, unchanged media versions and checks up to 96 outstanding files per pass in groups of four within a time budget. An existing collection may take several days. An incomplete set never gets a complete manifest. The backup store is separate, in the **same provider account**. Keep a [private family copy](release-v4.40.md#keep-a-family-copy) elsewhere too.

Open the sync status and expand **Backups & notifications**. No checkpoint is expected until the first successful run. A check older than 36 hours, repeated failures, or a photo count that stops progressing warrants checking the scheduled function logs. The panel reports the last checkpoint, not a guarantee that later edits are backed up. Avoid putting household keys, calendar addresses, records, or push endpoints in tickets.

### Rehearse without touching live data

Run `node --test tests/backup.test.mjs tests/family-copy.test.mjs tests/pages.test.mjs tests/changes.test.mjs tests/household.test.mjs`. These tests use isolated stores, exercise interruption and corruption, and verify the restored log, receipts and photo bytes.

For an authorized operator handling a real incident:

1. Preserve the current stores and each phone’s local copy, including any queued actions. Keep the legacy store read-only. Do not clear browser storage.
2. In an isolated environment, obtain read-only access to the backup store. Choose a complete manifest from the desired checkpoint. The private `status/<home>` record points to the latest inventory. Earlier manifests are under `manifest/<home>/`.
3. Use `restoreIntoEmpty(backup, home, manifest, { main, photos })` from `netlify/lib/backup.mjs` with **new, empty, disconnected staging stores**, with all workers disabled. It checks the manifest, log and photo hashes and writes the staged log last. There is no public restore endpoint.
4. Compare identifiers, revisions, later actions, receipts, tombstones, photo inventory and device revocations against current evidence. A historical image contains sensitive verifiers and old pending deliveries. Keep it offline. Never activate it wholesale or send old jobs.
5. Resolve differences through reviewed, revision-checked repairs. Verify both phones and a fresh checkpoint before considering recovery complete. Roll back a UI release only while retaining a compatible command API.

## Release checks

Run `npm run check`, `npm test` and `npm run test:e2e`. Test a 4.39 offline queue through the worker replacement. On a deploy preview use only `winnie-preview-demo`. Verify the isolated log accepts a change, another phone receives it, the first phone can reconnect, and the status endpoint requires authorization. Preview stores do not expose the production household.

After the merge, verify the public shell, service worker and unauthenticated API on the production hostname without making a care entry. The next automatic checkpoint, real calendar refresh and device notifications need observation in their own environment. A browser simulator cannot certify lock-screen delivery.
