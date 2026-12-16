// A pan is a fraction of the fitted photo, so rotation can keep the same
// point near the center. All gestures use the actual picture, not its mat.
export const fit = () => ({ scale: 1, x: 0, y: 0 });
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export function bounds(width, height, photoWidth, photoHeight) {
  if (
    ![width, height, photoWidth, photoHeight].every(
      (v) => v > 0 && Number.isFinite(v),
    )
  )
    return null;
  const ratio = Math.min(width / photoWidth, height / photoHeight);
  return { width, height, w: photoWidth * ratio, h: photoHeight * ratio };
}

export function placement(view, box) {
  const scale = clamp(view.scale, 1, 5);
  const limitX = Math.max(0, (box.w * scale - box.width) / 2);
  const limitY = Math.max(0, (box.h * scale - box.height) / 2);
  const left = clamp(view.x * box.w * scale, -limitX, limitX);
  const top = clamp(view.y * box.h * scale, -limitY, limitY);
  return { left, top, scale };
}

// Pointer coordinates are relative to the middle of the pane. Pinch and
// drag use the same transform. The midpoint can move while zooming.
export function focusAt(view, box, scale, from = { x: 0, y: 0 }, to = from) {
  const prior = placement(view, box);
  const next = clamp(scale, 1, 5);
  if (next === 1) return fit();
  const position = placement(
    {
      scale: next,
      x: ((prior.left - from.x) / prior.scale + to.x / next) / box.w,
      y: ((prior.top - from.y) / prior.scale + to.y / next) / box.h,
    },
    box,
  );
  return {
    scale: next,
    x: position.left / (box.w * next),
    y: position.top / (box.h * next),
  };
}
