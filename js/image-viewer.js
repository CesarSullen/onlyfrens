import { icon } from "./icons.js";
import { haptic, showToast } from "./utils.js";

const CLOSE_DISTANCE = 100;
const TAP_DISTANCE = 6;
const FIT_SCALE = 1.01;
// Below 1x is allowed while pinching and settles back to 1x on release
const MIN_SCALE = 0.6;
const MAX_SCALE = 5;

async function downloadImage(src) {
  try {
    const response = await fetch(src);
    if (!response.ok) throw new Error("download failed");
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `onlyfrens-${Date.now()}.${blob.type.split("/")[1] || "webp"}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    showToast("Foto descargada");
  } catch {
    showToast("No se pudo descargar la foto", "error");
  }
}

// Full-screen photo: pinch or wheel to zoom, drag to move, tap or drag down to close. The download button only shows when it is allowed.
export function openImageViewer(src, { download = false } = {}) {
  const opener = document.activeElement;
  const viewer = document.createElement("div");
  viewer.className = "image-viewer";
  viewer.setAttribute("role", "dialog");
  viewer.setAttribute("aria-modal", "true");
  viewer.setAttribute("aria-label", "Imagen");

  const image = document.createElement("img");
  image.src = src;
  image.alt = "";
  image.draggable = false;

  const closeBtn = document.createElement("button");
  closeBtn.className = "icon-btn image-viewer-close";
  closeBtn.setAttribute("aria-label", "Cerrar");
  closeBtn.innerHTML = icon("x", "bold");

  viewer.append(image, closeBtn);

  if (download) {
    const downloadBtn = document.createElement("button");
    downloadBtn.className = "icon-btn image-viewer-download";
    downloadBtn.setAttribute("aria-label", "Descargar foto");
    downloadBtn.innerHTML = icon("download-simple", "regular");
    downloadBtn.addEventListener("click", () => {
      haptic();
      downloadImage(src);
    });
    viewer.append(downloadBtn);
  }

  document.body.append(viewer);
  closeBtn.focus({ preventScroll: true });

  const pointers = new Map();
  let scale = 1;
  let x = 0;
  let y = 0;
  let startY = 0;
  let travel = 0;
  let pinched = false;
  let pinchStart = null;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey);
    viewer.classList.add("closing");
    setTimeout(() => viewer.remove(), 220);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }

  function onKey(e) {
    if (e.key === "Escape") close();
  }

  function render() {
    image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    const fading = !pinched && scale <= FIT_SCALE;
    viewer.style.setProperty("--fade", String(fading ? Math.max(0, 1 - y / 320) : 1));
  }

  // Back to 1x when nearly fitted, otherwise keep the zoomed photo from leaving the screen
  function clampPan() {
    if (scale < FIT_SCALE) {
      scale = 1;
      x = 0;
      y = 0;
      return;
    }
    const maxX = Math.max(0, (image.offsetWidth * scale - viewer.clientWidth) / 2);
    const maxY = Math.max(0, (image.offsetHeight * scale - viewer.clientHeight) / 2);
    x = Math.min(maxX, Math.max(-maxX, x));
    y = Math.min(maxY, Math.max(-maxY, y));
  }

  function settle() {
    clampPan();
    image.classList.add("settling");
    render();
    setTimeout(() => image.classList.remove("settling"), 250);
  }

  // The point of the photo under the screen position, measured from the photo center at 1x
  function anchorAt(px, py) {
    return {
      ax: (px - viewer.clientWidth / 2 - x) / scale,
      ay: (py - viewer.clientHeight / 2 - y) / scale,
    };
  }

  function zoomTo(next, px, py, anchor) {
    scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
    x = px - viewer.clientWidth / 2 - anchor.ax * scale;
    y = py - viewer.clientHeight / 2 - anchor.ay * scale;
  }

  function pinchState() {
    const [a, b] = [...pointers.values()];
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  document.addEventListener("keydown", onKey);
  closeBtn.addEventListener("click", close);

  viewer.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button") || pointers.size >= 2) return;
    image.classList.remove("settling");
    viewer.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      startY = e.clientY;
      travel = 0;
      pinched = false;
      return;
    }
    pinched = true;
    const { dist, midX, midY } = pinchState();
    pinchStart = { dist, scale, anchor: anchorAt(midX, midY) };
  });

  viewer.addEventListener("pointermove", (e) => {
    const previous = pointers.get(e.pointerId);
    if (!previous) return;
    const dx = e.clientX - previous.x;
    const dy = e.clientY - previous.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    travel += Math.abs(dx) + Math.abs(dy);

    if (pointers.size === 2) {
      const { dist, midX, midY } = pinchState();
      zoomTo(pinchStart.scale * (dist / pinchStart.dist), midX, midY, pinchStart.anchor);
      render();
    } else if (scale > FIT_SCALE) {
      x += dx;
      y += dy;
      render();
    } else if (!pinched) {
      y = Math.max(0, e.clientY - startY);
      render();
    }
  });

  function release(e) {
    if (!pointers.delete(e.pointerId) || pointers.size > 0) return;
    const fitted = scale <= FIT_SCALE && !pinched;
    if (fitted && e.type === "pointerup" && (travel < TAP_DISTANCE || y > CLOSE_DISTANCE)) {
      close();
      return;
    }
    settle();
  }

  viewer.addEventListener("pointerup", release);
  viewer.addEventListener("pointercancel", release);

  viewer.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      image.classList.remove("settling");
      const next = Math.max(1, scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)));
      zoomTo(next, e.clientX, e.clientY, anchorAt(e.clientX, e.clientY));
      clampPan();
      render();
    },
    { passive: false },
  );
}
