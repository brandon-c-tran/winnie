import { bounds, fit, focusAt, placement } from "../photo-zoom.js?v=4.40";
import { track } from "./activity.js?v=4.40";

function controls(section, original, signal, switchPhoto) {
  const stage = section.querySelector(".zoom-stage");
  const image = stage.querySelector("img");
  const minus = section.querySelector("[data-less]");
  const plus = section.querySelector("[data-more]");
  const reset = section.querySelector("[data-fit]");
  let view = fit(),
    box;
  const points = new Map();
  let gesture, last;
  function draw() {
    if (!box) return;
    const { left, top, scale } = placement(view, box);
    image.style.transform = `translate3d(${left}px,${top}px,0) scale(${scale})`;
    stage.classList.toggle("pannable", scale > 1);
    minus.disabled = scale === 1;
    plus.disabled = scale === 5;
    reset.textContent = Number(scale.toFixed(1)) + "×";
    reset.setAttribute("aria-label", reset.textContent + ", fit photo");
  }
  function resize() {
    points.clear();
    gesture = null;
    last = null;
    box = bounds(
      stage.clientWidth,
      stage.clientHeight,
      original.naturalWidth,
      original.naturalHeight,
    );
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  image.src = original.src;
  image.alt = original.alt;
  resize();
  function adjust(scale, from, to) {
    if (!box) return;
    view = focusAt(view, box, scale, from, to);
    draw();
  }
  minus.onclick = () => adjust(view.scale / 1.5);
  plus.onclick = () => adjust(view.scale * 1.5);
  reset.onclick = () => adjust(1);
  stage.onkeydown = (e) => {
    const moves = {
      ArrowLeft: [48, 0],
      ArrowRight: [-48, 0],
      ArrowDown: [0, -48],
      ArrowUp: [0, 48],
    };
    const move = moves[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (move) adjust(view.scale, { x: 0, y: 0 }, { x: move[0], y: move[1] });
    else if (e.key === "+" || e.key === "=") plus.click();
    else if (e.key === "-") minus.click();
    else if (e.key === "0") reset.click();
    else return;
    e.preventDefault();
  };
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function position(e) {
    const r = stage.getBoundingClientRect();
    return {
      x: e.clientX - r.left - r.width / 2,
      y: e.clientY - r.top - r.height / 2,
    };
  }
  function fingers() {
    const [a, b] = points.values();
    return b
      ? {
          mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          span: Math.max(1, distance(a, b)),
        }
      : { mid: a, span: 1 };
  }
  function begin(tap) {
    gesture = { view, ...fingers(), tap, swipe: tap && view.scale === 1 };
  }
  stage.onpointerdown = (e) => {
    if (!box || e.button !== 0 || points.size >= 2) return;
    stage.setPointerCapture(e.pointerId);
    points.set(e.pointerId, position(e));
    begin(points.size === 1);
  };
  stage.onpointermove = (e) => {
    if (!points.has(e.pointerId) || !gesture) return;
    points.set(e.pointerId, position(e));
    const { mid, span } = fingers();
    if (distance(mid, gesture.mid) > 6) gesture.tap = false;
    view = focusAt(
      gesture.view,
      box,
      (gesture.view.scale * span) / gesture.span,
      gesture.mid,
      mid,
    );
    draw();
  };
  stage.onlostpointercapture =
    stage.onpointercancel =
    stage.onpointerup =
      (e) => {
        if (!points.delete(e.pointerId) || !gesture) return;
        const mid = gesture.mid;
        if (e.type === "pointerup" && gesture.swipe) {
          const end = position(e);
          const dx = end.x - mid.x,
            dy = end.y - mid.y;
          if (Math.abs(dx) > Math.max(56, Math.abs(dy) * 1.5))
            switchPhoto(dx < 0 ? 1 : 0);
        }
        if (
          e.type === "pointerup" &&
          gesture.tap &&
          distance(mid, position(e)) < 8
        ) {
          if (
            last &&
            e.timeStamp - last.time < 340 &&
            distance(mid, last.mid) < 32
          ) {
            adjust(view.scale > 1 ? 1 : 2.5, mid);
            last = null;
          } else last = { time: e.timeStamp, mid };
        } else last = null;
        if (points.size) begin(false);
        else gesture = null;
      };
}

function open(trigger) {
  const target = trigger.querySelector("img");
  const pair = trigger.closest(".comparing");
  let originals = pair ? [...pair.querySelectorAll(".detail-photo")] : [target];
  if (originals.some((img) => !img.naturalWidth || !img.complete))
    originals = [target];
  const viewer = document.createElement("dialog");
  viewer.id = "photo-viewer";
  viewer.setAttribute(
    "aria-label",
    originals.length === 2 ? "Compare enlarged photos" : "Enlarged photo",
  );
  viewer.classList.toggle("two", originals.length === 2);
  viewer.innerHTML = `<header><div class="zoom-dates"></div><button type="button" autofocus data-zoom-close>Done</button></header>
   <div class="zoom-panes"></div>`;
  const tabs = viewer.querySelector(".zoom-dates");
  const panels = viewer.querySelector(".zoom-panes");
  const cleanup = new AbortController();
  const sources = originals.map((img) => img.src);
  function select(n) {
    for (let i = 0; i < originals.length; i++) {
      if (originals.length === 2)
        tabs.children[i].setAttribute("aria-pressed", String(i === n));
      panels.children[i].classList.toggle("current", i === n);
    }
  }
  originals.forEach((original, i) => {
    const section = document.createElement("section");
    const day =
      original.closest("figure").querySelector("time")?.textContent ||
      original.closest(".entry-detail")?.querySelector(".entry-dates dd")
        ?.textContent ||
      "Photo";
    const button = document.createElement(
      originals.length === 2 ? "button" : "span",
    );
    const letter = i ? "B" : "A";
    const clock = original
      .closest("figure")
      .querySelector(".print-log span")?.textContent;
    if (originals.length === 2) {
      button.innerHTML = `<b>${letter}</b>`;
      button.onclick = () => select(i);
    }
    const label = document.createElement("span");
    label.textContent = day;
    if (clock) {
      const time = document.createElement("small");
      time.textContent = clock;
      label.append(time);
    }
    button.append(label);
    tabs.append(button);
    section.innerHTML = `<div class="zoom-stage" tabindex="0" role="group" aria-label="Photo. Use plus and minus to zoom and arrow keys to move.">
     <img draggable="false" alt="">
   </div><div class="zoom-tools">
     <span></span>
     <button data-less aria-label="Zoom out">−</button>
     <button data-fit></button>
     <button data-more aria-label="Zoom in">+</button>
   </div>`;
    section.querySelector(".zoom-tools span").append(label.cloneNode(true));
    section.setAttribute(
      "aria-label",
      originals.length === 2 ? letter + ", " + day : day,
    );
    panels.append(section);
  });
  select(originals.indexOf(target));
  document.body.append(viewer);
  const parent = trigger.closest("dialog");
  const close = () => {
    if (viewer.open) viewer.close();
  };
  const observer = new MutationObserver(() => {
    if (
      !parent.open ||
      originals.some((img, i) => !img.isConnected || sources[i] !== img.src)
    )
      close();
  });
  observer.observe(parent, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "open"],
  });
  viewer.querySelector("[data-zoom-close]").onclick = close;
  viewer.onclose = () => {
    observer.disconnect();
    cleanup.abort();
    viewer.remove();
    if (parent.open && trigger.isConnected)
      trigger.focus({ preventScroll: true });
  };
  viewer.showModal();
  originals.forEach((img, i) =>
    controls(panels.children[i], img, cleanup.signal, (n) => {
      if (originals.length === 2 && tabs.offsetWidth) select(n);
    }),
  );
  track("photo_zoom");
}

// Wrap only photos on an entry or in the reader. Gallery tiles already
// have their own open action. Reuse their decoded blobs and read limits.
export function makeExpandable(img, retry) {
  if (
    !img.matches(".detail-image > .detail-photo,.print-detail > .detail-photo")
  )
    return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "photo-expand";
  button.innerHTML = `<span class="zoom-hint" aria-hidden="true"><svg viewBox="0 0 18 18" width="18" height="18"><path d="M1 7V1h6m4 0h6v6M1 11v6h6m4 0h6v-6" stroke="currentColor" stroke-width="2" fill="none"/></svg></span><span class="zoom-status" role="status"></span>`;
  img.before(button);
  button.prepend(img);
  img.draggable = false;
  const label = "Enlarge " + img.alt;
  const status = button.querySelector(".zoom-status");
  let state;
  function update(next) {
    if (state === next) return;
    state = next;
    button.dataset.state = state;
    status.textContent =
      state === "failed"
        ? "Photo unavailable. Try again"
        : state === "loading"
          ? "Loading photo…"
          : "";
    button.setAttribute("aria-label", status.textContent || label);
  }
  function ready() {
    update("ready");
  }
  img.onload = ready;
  img.onerror = () => {
    if (img.hasAttribute("src")) update("failed");
  };
  update(img.complete && img.naturalWidth ? "ready" : "loading");
  let start, fallback;
  button.addEventListener("pointerdown", (e) => {
    clearTimeout(fallback);
    start = e.isPrimary ? e : null;
  });
  function activate() {
    clearTimeout(fallback);
    start = null;
    if (
      !button.isConnected ||
      !button.closest("dialog[open]:not(.closing)") ||
      document.getElementById("photo-viewer")
    )
      return;
    if (state === "failed") {
      update("loading");
      retry();
    } else if (state === "ready" && img.naturalWidth) open(button);
  }
  const stayed = (e) =>
    start &&
    Math.hypot(start.clientX - e.clientX, start.clientY - e.clientY) < 10;
  button.onpointercancel = () => {
    clearTimeout(fallback);
    start = null;
  };
  button.onpointerup = (e) => {
    // A fast swipe can suppress the next synthetic click on a phone.
    // Let a normal tap finish on this button before adding a new modal.
    if (e.pointerType !== "touch") return;
    if (
      stayed(e) &&
      start.pointerId === e.pointerId &&
      e.timeStamp - start.timeStamp < 600
    )
      fallback = setTimeout(activate, 80);
    else start = null;
  };
  button.onclick = (e) => {
    if (!e.detail || stayed(e)) activate();
  };
  return update;
}
