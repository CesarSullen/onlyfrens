import { escapeHTML } from "./utils.js";
import { icon } from "./icons.js";
import { avatarSrc } from "./avatar.js";
import { openPost } from "./navigation.js";
import { playMusic, toggleMusic } from "./music-player.js";
import { haptic } from "./utils.js";

export const THOUGHT_LIMIT = 60;

// A single bubble hints at the photo the cloud belongs to.
function dotsHTML() {
  return `<i class="thought-dot"></i>`;
}

// "tail" says where the little bubbles go: "down" toward a profile photo below, "up" toward a photo above.
export function cloudHTML(text, { postId = "", tail = "up", mini = false, tag = "button", music = null } = {}) {
  const attr = (postId ? ` data-thought-post="${escapeHTML(postId)}"` : "") +
    (music ? ` data-preview="${escapeHTML(music.preview)}" data-art="${escapeHTML(music.artwork)}"` : "");
  const song = music && !mini ? musicRowHTML(music) : "";
  const type = tag === "button" ? ' type="button"' : "";
  return `<${tag} class="thought-cloud ${tail}${mini ? " mini" : ""}"${type}${attr}>${song}<span class="thought-text">${escapeHTML(text)}</span>${dotsHTML(tail)}</${tag}>`;
}

export function addCloudHTML({ mini = false, tag = "button", id = "thought-add" } = {}) {
  const type = tag === "button" ? ' type="button"' : "";
  return `<${tag} class="thought-cloud down add${mini ? " mini" : ""}" id="${id}"${type} aria-label="Añadir un pensamiento"><span class="thought-text">${icon("plus", "bold")}</span>${dotsHTML("down")}</${tag}>`;
}

// A vinyl with the cover in its label, and the song and artist next to it.
function musicRowHTML(music) {
  const line = (text) => `<span class="marquee-track"><span>${escapeHTML(text)}</span></span>`;
  return `<span class="thought-music"><span class="vinyl" role="button" aria-label="Reproducir o pausar" style="--art: url('${escapeHTML(music.artwork)}')"></span><span class="thought-song"><b class="marquee">${line(music.name)}</b><span class="marquee">${line(music.artist)}</span></span></span>`;
}

// Apple asks for a link to the song and credit for the preview wherever it plays.
export function musicCreditHTML(music) {
  if (!music) return "";
  return `<a class="thought-credit" href="${escapeHTML(music.url)}" target="_blank" rel="noopener noreferrer">${icon("vinyl-record", "regular")}Escuchar en Apple Music · Vista previa cortesía de iTunes</a>`;
}

const artPalettes = new Map();
const PALETTE_SIZE = 16;
const MIN_COLOR_GAP = 110;
const MIN_CONTRAST = 2.5;
const SCROLL_SPEED = 28;

function luminance([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrast(a, b) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// White or near black text, whichever reads better on the worst of the colors, with that contrast ratio.
function inkFor(colors) {
  const lums = colors.map(luminance);
  const worst = (ink) => Math.min(...lums.map((lum) => contrast(lum, ink)));
  const [white, dark] = [worst(1), worst(0.01)];
  return white >= dark ? { ink: "#fff", ratio: white } : { ink: "#15151a", ratio: dark };
}

// The two most present colors of the cover, favoring vivid pixels, as they appear in the image.
function paletteFrom(data) {
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const vivid = Math.max(r, g, b) - Math.min(r, g, b) + 24;
    const key = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, weight: 0 };
    bucket.r += r * vivid;
    bucket.g += g * vivid;
    bucket.b += b * vivid;
    bucket.weight += vivid;
    buckets.set(key, bucket);
  }
  const ranked = [...buckets.values()]
    .sort((x, y) => y.weight - x.weight)
    .map((bucket) => [bucket.r, bucket.g, bucket.b].map((sum) => Math.round(sum / bucket.weight)));
  if (!ranked.length) return null;
  const first = ranked[0];
  const second = ranked.find((color) => Math.hypot(...color.map((v, i) => v - first[i])) > MIN_COLOR_GAP) ?? first;
  let colors = [first, second];
  let { ink, ratio } = inkFor(colors);
  // No text color reads over both ends, so the cloud keeps only the main color.
  if (ratio < MIN_CONTRAST) {
    colors = [first, first];
    ({ ink } = inkFor([first]));
  }
  const [a, b] = colors.map((color) => `rgb(${color.join(" ")})`);
  return { a, b, ink };
}

// Colors for the cloud from the cover; null when the image can't be read.
function artPalette(url) {
  if (!artPalettes.has(url)) {
    artPalettes.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = PALETTE_SIZE;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, PALETTE_SIZE, PALETTE_SIZE);
            resolve(paletteFrom(ctx.getImageData(0, 0, PALETTE_SIZE, PALETTE_SIZE).data));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = url;
      }),
    );
  }
  return artPalettes.get(url);
}

// Long titles and artists slide through in a loop: a copy follows the text and the track moves one copy to the left.
function scrollLongSongs(root) {
  root.querySelectorAll(".marquee:not(.scrolling)").forEach((box) => {
    const track = box.firstElementChild;
    if (!box.clientWidth || track.scrollWidth <= box.clientWidth) return;
    const copy = track.firstElementChild.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    track.append(copy);
    box.classList.add("scrolling");
    const shift = track.firstElementChild.offsetWidth;
    box.style.setProperty("--marquee-shift", `${shift}px`);
    box.style.setProperty("--marquee-time", `${(shift / SCROLL_SPEED).toFixed(1)}s`);
  });
}

// Clouds with a song take the two main colors of its cover, and long song names start sliding.
export function tintClouds(root = document) {
  document.fonts.ready.then(() => requestAnimationFrame(() => scrollLongSongs(root)));
  root.querySelectorAll(".thought-cloud[data-art]").forEach(async (el) => {
    const palette = await artPalette(el.dataset.art);
    if (!palette) return;
    el.style.setProperty("--cloud-a", palette.a);
    el.style.setProperty("--cloud-b", palette.b);
    el.style.setProperty("--cloud-ink", palette.ink);
  });
}

// The row above the profile photo: the thought, or the add button on the own profile.
export function profileCloudHTML(profile, own) {
  if (profile.thought) {
    const { text, post_id, music } = profile.thought;
    return `<div class="profile-cloud">${cloudHTML(text, { postId: post_id, tail: "down", music })}</div>`;
  }
  return own ? `<div class="profile-cloud">${addCloudHTML()}</div>` : "";
}

// One small cloud per person above their photo, for the row at the top of the feed.
export function thoughtRowHTML(thoughts, own) {
  const mine = thoughts.find((thought) => thought.is_mine);
  const items = thoughts.map((thought) => thoughtItemHTML(thought));
  if (!mine) {
    items.unshift(`
      <div class="thought-item" data-add="true">
        ${addCloudHTML({ mini: true, tag: "div", id: "row-thought-add" })}
        <img class="avatar" src="${escapeHTML(avatarSrc(own))}" alt="" />
        <span class="thought-item-name">Tú</span>
      </div>`);
  }
  return items.join("");
}

function thoughtItemHTML({ post_id, text, is_mine, author, music }) {
  return `
    <button class="thought-item" type="button" data-post="${escapeHTML(post_id)}">
      ${cloudHTML(text, { tail: "down", mini: true, tag: "div", music })}
      <img class="avatar" src="${escapeHTML(avatarSrc(author))}" alt="" loading="lazy" decoding="async" />
      <span class="thought-item-name">${is_mine ? "Tú" : escapeHTML(author?.display_name ?? "")}</span>
    </button>`;
}

// Tapping the cloud opens its post; tapping the vinyl plays or pauses the song. Also colors the cloud.
export function bindProfileCloud(cardEl) {
  tintClouds(cardEl);
  const song = cardEl.querySelector(".thought-cloud[data-preview]");
  if (song) playMusic(song, { auto: true });
  cardEl.querySelector("[data-thought-post]")?.addEventListener("click", (e) => {
    haptic();
    if (e.target.closest(".vinyl")) toggleMusic(e.currentTarget);
    else openPost(e.currentTarget.dataset.thoughtPost);
  });
}
