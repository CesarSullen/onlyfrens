import { likePost, unlikePost, repost, undoRepost, deletePost, setThought, getUserId } from "./api.js";
import { showToast, showActions, undoable, formatPostTime, haptic, replay, escapeHTML } from "./utils.js";
import { icon } from "./icons.js";
import { verifiedBadgeHTML } from "./verified.js";
import { avatarSrc } from "./avatar.js";
import { linkifyHashtags } from "./hashtags.js";
import { openHashtag, openPost, openUserProfile } from "./navigation.js";
import { cacheGet } from "./cache.js";
import { getAnonSetting } from "./anon-settings.js";
import { sharePostCard } from "./post-capture.js";
import { EDIT_MIN_FRIENDS, EDIT_WINDOW_MS } from "./tiers.js";
import { cloudHTML, musicCreditHTML, tintClouds, THOUGHT_LIMIT } from "./thought.js";
import { toggleMusic } from "./music-player.js";

function isBirthdayToday(profile) {
  if (!profile?.birthday_day || !profile?.birthday_month) return false;
  const today = new Date();
  return profile.birthday_day === today.getDate() && profile.birthday_month === today.getMonth() + 1;
}

function actionButtonHTML({ cls, label, name, active, count, extra = "" }) {
  return `
    <button class="action-btn ${cls}${active ? " active" : ""}" aria-label="${label}" ${extra}>
      <span class="action-icon">
        ${icon(name, "regular", "icon-outline")}
        ${icon(name, "fill", "icon-filled")}
      </span>
      <span class="action-count">${count ?? 0}</span>
    </button>
  `;
}

export function postCardHTML(post) {
  const author = post.author ?? { display_name: "Desconocido", username: "" };
  const content = post.post_content;

  const birthdayPill = isBirthdayToday(author)
    ? `<div class="pill pill-birthday">${icon("cake", "fill")}Cumpleaños</div>`
    : "";

  // Anonymous posts: replies are open (and anonymous), but no reposts and no list of who liked them.
  const anonymous = content.anonymous === true;

  // Anonymous for friends: the author's friends see the post without a name or photo.
  const friendsAnonymous = content.friends_anonymous === true;

  const anonymousPill = anonymous && !post.is_repost
    ? `<div class="pill pill-anonymous">${icon("eye-slash", "regular")}Anónimo</div>`
    : "";

  const friendPill = friendsAnonymous && !post.is_repost
    ? `<div class="pill pill-friend">${icon("incognito", "regular")}Amigo</div>`
    : "";

  const repostPill = post.is_repost
    ? `<div class="pill pill-repost">${icon("arrows-clockwise", "regular")}Compartido</div>`
    : "";

  const isThought = content.is_thought === true && !post.is_repost;

  const textHTML = isThought
    ? cloudHTML(content.text_content ?? "", { tail: "up", music: content.music }) + musicCreditHTML(content.music)
    : content.text_content
    ? `<p class="post-text">${linkifyHashtags(content.text_content)}</p>`
    : "";

  const images = [content.image_url, content.image_url_2].filter(Boolean);
  const imagesHTML = images.length
    ? `<div class="post-images${images.length === 2 ? " two" : ""}">${images
        .map((url) => `<img class="post-image" src="${escapeHTML(url)}" loading="lazy" decoding="async" alt="" />`)
        .join("")}</div>`
    : "";

  const repostButton = content.is_repostable && !anonymous
    ? actionButtonHTML({
        cls: "repost-btn",
        label: "Repostear",
        name: "arrows-clockwise",
        active: post.reposted_by_me,
        count: post.repost_count,
        extra: `data-content-id="${escapeHTML(content.id)}"`,
      })
    : "";

  // Any account can share the post as an image, as long as the author allows it.
  const downloadable = content.allow_download !== false && !isThought;
  const shareButton = downloadable
    ? `<button class="action-btn share-btn" aria-label="Compartir como imagen"><span class="action-icon">${icon("export", "regular")}</span></button>`
    : "";

  const isContentOwner = content.author_id
    ? content.author_id === getUserId()
    : post.is_mine && !post.is_repost;

  const canThought =
    isContentOwner && !post.is_repost && !anonymous && !friendsAnonymous && images.length === 0 && !!content.text_content && content.text_content.length <= THOUGHT_LIMIT;
  const hasStats = isContentOwner && !anonymous;
  const hasMenu = post.is_mine || hasStats;
  const signature = [
    post.like_count,
    post.comment_count,
    post.repost_count,
    post.liked_by_me,
    post.reposted_by_me,
    content.text_content,
    content.edited_at,
    isThought,
    friendsAnonymous,
    content.music?.id,
    author.display_name,
    author.avatar_url,
  ].join("|");

  const profileAttr = anonymous || friendsAnonymous
    ? ""
    : post.is_mine
    ? 'data-profile=""'
    : author.username
      ? `data-profile="${escapeHTML(author.username)}"`
      : "";

  return `
    <article class="post-card fade-in" data-post-id="${escapeHTML(post.id)}" data-sig="${escapeHTML(signature)}" data-created="${escapeHTML(post.created_at)}" data-is-repost="${post.is_repost}" data-anonymous="${anonymous}" data-friends-anonymous="${friendsAnonymous}" data-downloadable="${downloadable}" data-mine="${Boolean(post.is_mine)}" data-thought="${isThought}" data-can-thought="${canThought}" data-stats="${hasStats}">
      ${birthdayPill}
      ${anonymousPill}
      ${friendPill}
      ${repostPill}
      <header class="post-header">
        <img class="avatar${profileAttr ? " tappable" : ""}" ${profileAttr} src="${escapeHTML(avatarSrc(author))}" alt="" loading="lazy" decoding="async" />
        <div>
          <p class="post-author${profileAttr ? " tappable" : ""}" ${profileAttr}>${escapeHTML(author.display_name)}${verifiedBadgeHTML(author)}</p>
          <p class="post-time">${formatPostTime(post.created_at)}${content.edited_at ? " · editado" : ""}</p>
        </div>
        ${hasMenu ? `<button class="post-menu-btn" aria-label="Más opciones">${icon("dots-three", "bold")}</button>` : ""}
      </header>
      ${textHTML}
      ${imagesHTML}
      <div class="post-actions">
        ${actionButtonHTML({ cls: "like-btn", label: "Me gusta", name: "heart", active: post.liked_by_me, count: post.like_count })}
        ${actionButtonHTML({ cls: "comment-btn", label: "Respuestas", name: "chat-circle", active: false, count: post.comment_count })}
        ${repostButton}
        ${shareButton}
      </div>
    </article>
  `;
}

export function adjustCount(btn, delta) {
  const countEl = btn.querySelector(".action-count");
  countEl.textContent = Math.max(0, Number(countEl.textContent) + delta);
  countEl.dataset.dir = delta > 0 ? "up" : "down";
  replay(countEl, "tick");
}

const BURST_DOTS = 6;

function celebrate(btn) {
  const iconEl = btn.querySelector(".action-icon");
  if (!btn.classList.contains("like-btn")) {
    replay(iconEl, "spin");
    return;
  }

  replay(iconEl, "beat");
  for (let i = 0; i < BURST_DOTS; i++) {
    const dot = document.createElement("i");
    dot.className = "burst-dot";
    dot.style.setProperty("--angle", `${(360 / BURST_DOTS) * i}deg`);
    dot.addEventListener("animationend", () => dot.remove());
    iconEl.append(dot);
  }
}

async function handleToggle(btn, postId, { add, remove }) {
  const wasActive = btn.classList.contains("active");
  btn.classList.toggle("active", !wasActive);
  adjustCount(btn, wasActive ? -1 : 1);
  haptic();
  if (!wasActive) celebrate(btn);

  try {
    await (wasActive ? remove(postId) : add(postId));
  } catch (err) {
    btn.classList.toggle("active", wasActive);
    adjustCount(btn, wasActive ? 1 : -1);
    showToast(err.message, "error");
  }
}

// The height is fixed first so the card can shrink to nothing instead of vanishing at once.
function hideCard(card) {
  card.style.height = `${card.offsetHeight}px`;
  card.classList.add("removing");
}

function showCard(card) {
  if (!card.isConnected) return;
  card.classList.remove("removing");
  card.style.height = "";
  replay(card, "fade-in");
}

function handleDelete(card, postId) {
  undoable({
    message: card.dataset.isRepost === "true" ? "Publicación compartida quitada" : "Publicación eliminada",
    hide: () => hideCard(card),
    restore: () => showCard(card),
    commit: async (options) => {
      const onPostPage = card.isConnected && card.closest("[data-post-page]") !== null;
      await deletePost(postId, options);
      card.remove();
      if (onPostPage) history.back();
    },
  });
}

async function changeThought(card, postId, mark) {
  try {
    await setThought(postId, mark);
    showToast(mark ? "Ahora es tu pensamiento" : "Ya no es tu pensamiento");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function openPostMenu(card, postId) {
  const items = [];
  const isThought = card.dataset.thought === "true";

  // From 30 friends the author can fix the text of their own post during the first minutes.
  const friendCount = cacheGet("profile")?.profile?.friend_count ?? 0;
  const recent = Date.now() - new Date(card.dataset.created).getTime() < EDIT_WINDOW_MS;
  if (card.dataset.mine === "true" && card.dataset.isRepost !== "true" && friendCount >= EDIT_MIN_FRIENDS && recent && !isThought) {
    items.push({
      label: "Editar texto",
      onClick: () => import("./post-editor.js").then(({ openPostEditor }) => openPostEditor(card)),
    });
  }
  if (card.dataset.canThought === "true") {
    items.push({
      label: isThought ? "Quitar como pensamiento" : "Marcar como pensamiento",
      onClick: () => changeThought(card, postId, !isThought),
    });
  }
  if (card.dataset.stats === "true") {
    items.push({
      label: "Ver interacciones",
      onClick: () => import("./interactions.js").then(({ openInteractions }) => openInteractions(postId)),
    });
  }
  if (card.dataset.mine === "true") {
    items.push({
      label: card.dataset.isRepost === "true" ? "Quitar publicación compartida" : "Eliminar publicación",
      destructive: true,
      onClick: () => handleDelete(card, postId),
    });
  }

  showActions(items);
}

function onCardClick(e) {
  const card = e.target.closest(".post-card");
  if (!card) return;
  const postId = card.dataset.postId;
  const hit = (selector) => e.target.closest(selector);
  let el;

  if (hit(".thought-credit")) {
    return;
  } else if ((el = hit(".vinyl"))) {
    haptic();
    toggleMusic(el.closest(".thought-cloud"));
  } else if ((el = hit(".like-btn"))) {
    handleToggle(el, postId, {
      add: (id) => likePost(id, { anonymous: getAnonSetting("anon_likes") }),
      remove: unlikePost,
    });
  } else if ((el = hit(".repost-btn"))) {
    handleToggle(el, postId, { add: repost, remove: undoRepost });
  } else if (hit(".comment-btn")) {
    const pageEl = card.closest("[data-post-page]");
    if (pageEl) pageEl.querySelector(".reply-input")?.focus();
    else openPost(postId);
  } else if (hit(".share-btn")) {
    sharePostCard(card);
  } else if (hit(".post-menu-btn")) {
    haptic();
    openPostMenu(card, postId);
  } else if ((el = hit("[data-profile]"))) {
    haptic();
    openUserProfile(el.dataset.profile);
  } else if ((el = hit(".hashtag"))) {
    haptic();
    openHashtag(el.dataset.tag);
  } else if ((el = hit(".post-image"))) {
    // Saving a photo needs the photo downloads reward (blue tier or higher) and the author's permission.
    const download = card.dataset.downloadable === "true" && (cacheGet("profile")?.profile?.verified_tier ?? 0) >= 1;
    import("./image-viewer.js").then(({ openImageViewer }) => openImageViewer(el.currentSrc || el.src, { download }));
  } else if (!card.closest("[data-post-page]") && !window.getSelection()?.toString()) {
    haptic();
    openPost(postId);
  }
}

// One click listener per container; cards can be swapped without binding again.
export function attachPostCardListeners(container) {
  tintClouds(container);
  if (!container.dataset.postListeners) {
    container.dataset.postListeners = "true";
    container.addEventListener("click", onCardClick);
  }

  container.querySelectorAll(".post-image").forEach((image) => {
    if (image.complete) return;
    image.classList.add("pending");
    const ready = () => image.classList.remove("pending");
    image.addEventListener("load", ready, { once: true });
    image.addEventListener("error", ready, { once: true });
  });
}

// Updates the list in place: unchanged cards stay untouched, so a refresh doesn't flash or replay animations.
export function renderPosts(container, posts, emptyHTML = "") {
  const cards = [...container.children].filter((el) => el.classList.contains("post-card"));
  const reconcile = cards.length > 0 && cards.length === container.children.length && posts.length > 0;

  if (!reconcile) {
    container.innerHTML = posts.length ? posts.map(postCardHTML).join("") : emptyHTML;
    attachPostCardListeners(container);
    return;
  }

  const current = new Map(cards.map((card) => [card.dataset.postId, card]));
  const template = document.createElement("template");
  template.innerHTML = posts.map(postCardHTML).join("");

  const nodes = [...template.content.children].map((fresh) => {
    const old = current.get(fresh.dataset.postId);
    if (!old) return fresh;
    if (old.dataset.sig === fresh.dataset.sig) return old;
    fresh.classList.remove("fade-in");
    return fresh;
  });

  const keep = new Set(nodes);
  cards.forEach((card) => {
    if (!keep.has(card)) card.remove();
  });
  nodes.forEach((node, i) => {
    const at = container.children[i];
    if (at !== node) container.insertBefore(node, at ?? null);
  });
  attachPostCardListeners(container);
}
