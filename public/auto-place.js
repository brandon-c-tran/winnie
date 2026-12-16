import { canCaptureHere, capturePlace, validPin } from "./care-state.js?v=4.39";

// One request per new entry. Never wait for GPS before saving care.
export function createAutoPlace({
  getEvent,
  save,
  enabled,
  capture = capturePlace,
  report = () => {},
  measure = () => {},
}) {
  const pending = new Map();
  const cancel = (id) => pending.delete(id);
  async function attach(id) {
    const original = getEvent(id);
    if (
      !enabled() ||
      !original ||
      original.deletedAt ||
      !canCaptureHere(original) ||
      original.location ||
      validPin(original.placePin) ||
      pending.has(id)
    )
      return;
    const startedFor = original.time;
    const token = {};
    pending.set(id, token);
    measure("fix_start");
    let outcome = "fix_cancel";
    report(id, "Finding location…");
    try {
      const pin = await capture();
      const current = getEvent(id);
      if (
        pending.get(id) !== token ||
        !enabled() ||
        !current ||
        current.deletedAt ||
        current.time !== startedFor ||
        !canCaptureHere(current) ||
        current.location ||
        validPin(current.placePin)
      )
        return;
      await save(id, pin, current.revision);
      outcome = "fix_saved";
      report(id, "Location saved with this entry.");
    } catch {
      if (pending.get(id) === token){
        outcome = "fix_failed";
        report(id, "Entry saved. Location unavailable this time.");
      }
    } finally {
      measure(outcome);
      if (pending.get(id) === token) pending.delete(id);
    }
  }
  return { attach, cancel, isPending: id => pending.has(id), cancelAll: () => pending.clear() };
}
