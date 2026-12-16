# Reviewing Winnie’s activity

Open **Menu → Navigation & usage → Activity report** on the phone you use for logging. Each counter starts when this phone first runs a version that includes it. The report cannot reconstruct past taps from Winnie’s care records.

## What to check each month

1. **Protect quick logging.** In Overview, compare saves and active days over two 28-day periods. Look at Undos, local save errors and searches with no results. Inspect the raw counts behind any change before redesigning a flow.
2. **Decide which shortcuts help.** In Features, compare days opened with days using controls. An open can mean someone just looked at a chart. A screen with few taps can still be useful for reading. The shortcut remains a personal choice.
3. **Evaluate suggestions.** Compare how often a card was visible with how often someone used it. For possible walks, check time reviews and saves. A rarely visible card and a frequently skipped card call for different changes. A handful of impressions is weak evidence.
4. **Check a release.** In Reliability, look for more slow local saves or blocked sync attempts. To compare layouts fairly, use the CSV to group the same release by layout. Divide slow saves by all timed local saves in that group. Check the sample sizes and time spent offline.

## How to read Daily care

In **Features**, compare the one-tap meal offers shown and used with one-tap saves in **Daily care**. A hidden button adds no views. One tap can send you to the picker if the last meal changed. Undo leaves the original tap and local save counted. A new app load can show the same offer again. Check the release and the number of days before changing a shortcut.

Use the partner recap and time change counts to see where an extra step earns its place. An opened recap may answer the whole question without an entry tap. Chart switches record deliberate changes between mornings and evenings. The automatic change at dinner adds no switch. The camera counters distinguish a request, a reported cancellation and a local save. Closing the app or a browser that skips the cancel event can leave a request without a matching result.

## What counts

- All dates use America/Los_Angeles. Each period includes today. A previous period appears once records reach its first day. A missing day means there were no recorded counts. The app may have been closed, disabled, offline on another device or missing history.
- An active day has an interaction, a session or a new care save. A session starts at the first control activation after loading or after 30 minutes without another activation. Loading into Today and switching back to Today are separate. Form controls, search and button actions count for their owning screen. Settings tracks opens only.
- A care save counts a new local care entry before undo. Imports and standalone photo moments are separate. A search counts after a half-second pause with nonempty input. Search text stays out of the report.
- Album, Timeline and Insights counts distinguish browsing from opening the original log. Starting a comparison counts once when a photo is pinned. Changing calendar months and selecting a morning or evening count as actions. The report contains no photo IDs, browsed dates, entries, clock choices or chart values.
- Cards count as shown once at least half visible or activated. Shown and used each count once per card per page load per day. Changing a suggestion can produce a new card. Reviews and saves count actual actions and can repeat. None of these numbers represent distinct people or confirmed walks unless a walk was saved.
- Timed changes include edits, deletions and other queued commands. Sync confirmation includes time offline. Multiple unsuccessful retries in a row count as one interruption until a successful sync in that page. Acknowledgments may occur on a later day, release or layout. These totals can differ from care saves.

## Storage and export

Counts follow the existing local visit preference, enabled by default. **Turn off and clear activity** clears these counts and the recent navigation history for this profile on this device. It keeps the pinned shortcut and shared care records. The 28-day shortcut history and the 180-day activity database are separate. Old activity is pruned on the next read or write. Storage failures can limit activity to the current page.

No analytics service receives these counters. **Save JSON** includes the metric dictionary and daily counts. **Save CSV** gives one row per day, version, layout and metric with a positive count. **Share report** uses the system share sheet where supported. All exports include up to 180 days regardless of the selected view. Overlapping exports cover the same days, so avoid adding them together. Files can reveal daily routines. Share them only with someone you choose.

Developers can add fixed names in `public/activity.js` and call `track` with those names at the relevant action or outcome. Keep the JSON schema `winnie.activity.v1` compatible. Never add event payloads, search queries, text, timestamps, coordinates, file contents, error messages or identifiers. Test exports and opt-out behavior when adding counters.
