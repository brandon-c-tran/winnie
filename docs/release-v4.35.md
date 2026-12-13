# Winnie 4.35 · Daily care

Local candidate for Brandon and Kim, based on 4.34 (`9e2214d`). The shared app is still on 4.34. These changes include the client, the offline shell and server checks for new meals and medication entries. No household migration or backfill is required.

## Why these changes

The available 28 complete days of manual records ended October 12, 2026. They showed frequent bathroom and meal logging, care shared on most days, repeated foods, photos alongside most poop records and occasional late entries. This is a historical sample. It cannot tell us how often someone opened a page or whether every walk was recorded. The design keeps Today, Logbook and Menu in place.

| Try this | Look for |
| --- | --- |
| Tap Pee. Tap the time on the confirmation. | Move the original log earlier or set an exact time. A saved pin can stay or be removed. Another tap still works immediately after Undo. |
| Tap Poop and close the camera. | The log remains. Camera launch is optional per phone and profile. Today → Photo offers recent poop logs that still need a picture. If a partner changes the target during capture, check the revised entry before choosing a picture again. |
| Check Meal before dinner. | The tile shows the last food, time and caregiver. When the same food repeats around a usual mealtime, a button can log it in one tap. A stale connection hides it. Turn it off in Meal → Manage foods. |
| Open the other caregiver’s recap. | See the last 24 hours, including late entries, with links to the underlying logs. New arrivals wait for a separate tap. Shared corrections update an open entry. |
| Save while disconnected and reconnect. | Pending changes stay with their caregiver. A previously unseen partner meal or medication entry near the same time prompts review. Keeping the shared entry never approves a later queued deletion. Medication always requires its own action. |
| Open This week and turn the phone. | Compare morning pee and poop pairs or see the evening meal and last pee. Tap a day to replay the actual entries. Open the Duo like a book to keep the buttons beside the day’s log. Upright puts all three common logs in one row. |
| Open Winnie Wrapped. | See the calendar year and days both people logged care. Save a sky with a star per recorded day. The image omits caregiver names, photos and places. Only the separate Share action opens native sharing. |

The location option stays in place. Links between two eligible pins describe their separation. They never infer a route, start background tracking or automatically record a walk. Counts remain local and optional. See [Activity](activity.md) for the difference between seeing a shortcut, using it and saving an entry, and [Product](../PRODUCT.md) for timing rules and thresholds.

## Reading a log

Today, partner recaps and the meal picker give the event, caregiver, food and time distinct positions. Overnight entries show Yesterday above the time in lists. On small meal tiles, the portrait identifies the caregiver and the accessible description includes the name. Activity pairs counts with their labels. A new check catches bullet separators in app copy. Punctuation in your own food names and notes stays intact.

## Review and verification

The companion phone preview uses synthetic logs. If a file viewer disables scripts or clips the app, the same file offers a screenshot comparison. Open the downloaded file in a current browser for the interactive version. Pick **After → Log Chicken → Try it → See Kim’s side** to check the handoff. Switching sides preserves the shared sample and each side’s reading position. Switching versions or resetting starts fresh. The preview simulates sync and uses a bundled picture for the camera. It never connects to the household.

For a local run from the repository use `npm run dev` with the default fixtures. Open `http://localhost:4173` and join `winnie-local-demo` in two separate browser profiles. Choose one caregiver per profile. This server keeps changes in memory.

- On December 13, 2026, `npm run check` passed, including ESLint. All 221 unit tests passed. The first browser run passed 330 of 332 cases. It caught a missing photo status and a misplaced SF time label. After fixing both, all 44 cases in the follow-up run passed on iPhone-sized WebKit and Pixel-sized Chrome. That run included a new test in both browsers for punctuation in food names.
- `e2e/offline-camera.spec.mjs` takes an isolated test server out of service. The original photo and tag stayed readable after a reload and a full tab close and reopen. After reconnection, a second browser profile opened one photo on the same log.
- In isolated upgrade tests, a queued log and unfinished draft survived the 4.34 update and two disconnected restarts. Both saved once on reconnect. An interrupted later installation left 4.35 usable offline. Older drafts without an owner are assigned to the signed-in caregiver on first recovery.
- In a separate layout check, the save confirmation stayed clear of all six quick actions at 65 screen sizes in both engines. This included short phone windows, sideways cover screens, upright and open-book layouts.
- Median local save time for 15 successive offline Pee calls with 5,071 initial synthetic entries went from 43.9 to 27.7 ms in Chrome and 59 to 37 ms in WebKit. The test bypassed the gesture debounce and excluded the network and next paint. These are desktop browser measurements.

### What to check after four weeks

On each participating phone, compare days the meal shortcut appeared with days it was tapped, then check repeat saves and overall Undos. Look at pauses and failed local saves alongside quicker logging. For the camera shortcut, compare requests, cancellations and saves. A low recap tap count alone cannot show whether the visible summary already answered the question. Keep shortcut placement a personal choice.

### Still to verify on hardware

The real camera and photo picker, device GPS, notifications, native image sharing, safe areas and the physical Duo fold need a device check. The tests use fixtures and emulated viewports. No public release, external notifications or changes to the household log were made.
