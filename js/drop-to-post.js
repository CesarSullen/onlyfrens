// Dragging and pasting images: shared by the composer and the app, so a photo dropped anywhere starts a post.

const hasFiles = (e) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

function isImage(file) {
  return file.type.startsWith("image/");
}

// The overlay is built once and reused.
let globalOverlay = null;

export function createDropOverlay(text) {
  if (globalOverlay) return globalOverlay;

  globalOverlay = document.createElement("div");
  globalOverlay.className = "composer-drop global";
  globalOverlay.setAttribute("aria-hidden", "true");

  const art = document.createElement("img");
  art.className = "composer-drop-art";
  art.src = "assets/composer/drop-image.svg";
  art.alt = "";

  const label = document.createElement("p");
  label.className = "composer-drop-text";
  label.textContent = text;

  globalOverlay.append(art, label);
  document.body.append(globalOverlay);
  return globalOverlay;
}

// Files dropped on the page go to onFiles; the overlay only shows while canAccept allows it.
// Calling preventDefault on dragover and drop is what stops the browser from opening the image.
export function watchImageDrops({ dropEl, onFiles, isBlocked = () => false, canAccept = () => true, signal }) {
  const options = signal ? { signal } : undefined;
  let depth = 0;

  function hide() {
    depth = 0;
    dropEl.classList.remove("active");
  }

  // Dragging also fires enter and leave for every child, so the depth tells when the pointer really left.
  document.addEventListener(
    "dragenter",
    (e) => {
      if (!hasFiles(e) || isBlocked()) return;
      e.preventDefault();
      depth += 1;
      if (canAccept()) dropEl.classList.add("active");
    },
    options,
  );

  document.addEventListener(
    "dragover",
    (e) => {
      if (hasFiles(e) && !isBlocked()) e.preventDefault();
    },
    options,
  );

  document.addEventListener(
    "dragleave",
    (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      const outside = e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
      if (depth === 0 || (e.relatedTarget === null && outside)) hide();
    },
    options,
  );

  document.addEventListener(
    "drop",
    (e) => {
      if (!hasFiles(e) || isBlocked()) return;
      e.preventDefault();
      hide();
      onFiles(Array.from(e.dataTransfer.files));
    },
    options,
  );
}

// Only a pasted image is handled; pasting text keeps working as usual.
export function watchImagePaste({ onFiles, isBlocked = () => false, signal }) {
  document.addEventListener(
    "paste",
    (e) => {
      if (isBlocked()) return;
      const images = Array.from(e.clipboardData?.files ?? []).filter(isImage);
      if (images.length === 0) return;
      e.preventDefault();
      onFiles(images);
    },
    signal ? { signal } : undefined,
  );
}
