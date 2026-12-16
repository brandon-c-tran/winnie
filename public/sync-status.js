// A successful check typically arrives every 15 seconds. Once two polls
// have passed, avoid treating a cached log as a current partner handoff.
export function sharedStatus(
  sync,
  online = navigator.onLine,
  now = Date.now(),
) {
  const { lastChecked, lastError, busy } = sync;
  const waiting = sync.data.queue.length;
  const errors = sync.data.queue.filter((item) => item.error).length;
  const recent =
    !sync.needsCheck &&
    lastChecked > 0 &&
    now >= lastChecked &&
    now - lastChecked < 30000;
  const heldBy = sync.data.heldBy;
  const current = recent && online && !lastError && !errors && !heldBy;
  const local = waiting
    ? `${waiting === 1 ? "One change is" : waiting + " changes are"} saved on this phone.`
    : "";
  const risk = "Entries from the other phone may be missing.";
  let flag = "pending",
    summary,
    title,
    message;
  if (errors) {
    flag = "review";
    summary = `${errors} to review`;
    title = "Needs review";
    message = `${local} ${errors === 1 ? "One needs" : errors + " need"} your review. Compare the two versions before deciding what to keep.`;
    if (!online) message += " This phone is offline.";
  } else if (heldBy && !waiting) {
    const name =
      heldBy === "kim"
        ? "Kim"
        : heldBy === "brandon"
          ? "Brandon"
          : "the other person";
    flag = "review";
    summary = "Switch profile";
    title = "Changes saved under another profile";
    message =
      "Some changes are still on this phone. In Settings, switch to " +
      name +
      " to finish syncing them.";
    if (!online) message += " This phone is offline.";
  } else if (!online || lastError) {
    flag = online ? "review" : "offline";
    title = online ? "Sync needs attention" : "Offline";
    summary = waiting ? `${waiting} not sent` : title;
    message = [
      local,
      online
        ? "Couldn’t confirm the shared log. " + lastError
        : "This phone is offline.",
      risk,
      "You can keep logging here. Winnie will try again automatically.",
    ]
      .filter(Boolean)
      .join(" ");
  } else if (waiting) {
    title = "Not sent yet";
    summary = busy ? "Sending" : `${waiting} not sent`;
    message =
      local +
      " The other phone won’t see " +
      (waiting === 1 ? "it" : "them") +
      " until sync finishes.";
  } else if (sync.localWrites) {
    summary = "Saving";
    title = "Saving on this phone";
    message = "Keep Winnie open until the change is saved.";
    if (!recent) message += " " + risk;
  } else if (!recent) {
    summary = busy ? "Checking" : lastChecked ? "Check sync" : "Opening";
    title = busy ? "Checking the shared log" : "Waiting for a check";
    message = risk + " You can still log on this phone.";
  } else {
    flag = "ok";
    title = summary = "Up to date";
    message = "Everything saved on this phone is in the shared log.";
  }
  return {
    flag,
    summary,
    title,
    message,
    errors,
    current,
    expires: current ? lastChecked + 30000 : 0,
  };
}
