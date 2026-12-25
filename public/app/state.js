// Mutable state shared across modules.
export const state = {
  insightTopic: "poop",
  insightView: "recent",
  tab: "today",
  filter: "moments",
  limit: 60,
  quickPhoto: null,
  lastUndo: null,
  actionLock: 0,
  lastLogType: null,
  formPhotos: [],
  formType: null,
  detailId: null,
  dialogReturn: null,
  freshEntry: null,
  flashEntry: null,
  early: { type: "pee", ago: 15 },
};
