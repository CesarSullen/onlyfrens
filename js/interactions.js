import { getInteractions } from "./api.js";
import { showList, escapeHTML, haptic, emptyLabelHTML } from "./utils.js";
import { loaderHTML } from "./loader.js";
import { openUserProfile } from "./navigation.js";
import { verifiedBadgeHTML } from "./verified.js";
import { avatarSrc } from "./avatar.js";


function personRowHTML(profile, index) {
  // Anonymous likes are not tappable and show no username.
  const anonymous = profile?.anonymous === true;
  return `
    <div class="friend-row liker-row${anonymous ? "" : " tappable"}"${anonymous ? "" : ` data-profile="${escapeHTML(profile?.username ?? "")}"`} style="--i: ${Math.min(index, 8)}">
      <img class="avatar" src="${escapeHTML(avatarSrc(profile))}" alt="" loading="lazy" decoding="async" />
      <div class="friend-info">
        <p class="friend-name">${escapeHTML(profile?.display_name ?? "Desconocido")}${verifiedBadgeHTML(profile)}</p>
        ${anonymous ? "" : `<span class="friend-sub">@${escapeHTML(profile?.username ?? "")}</span>`}
      </div>
    </div>
  `;
}

function sectionHTML(title, profiles, startIndex) {
  if (profiles.length === 0) return "";
  return `
    <p class="friends-section-title liker-section-title">${title} (${profiles.length})</p>
    ${profiles.map((profile, i) => personRowHTML(profile, startIndex + i)).join("")}
  `;
}

function messageHTML(text) {
  return emptyLabelHTML(escapeHTML(text), "liker-empty");
}

export async function openInteractions(postId) {
  const listEl = showList("Interacciones", loaderHTML());

  try {
    const { likers, reposters } = await getInteractions(postId);

    listEl.innerHTML =
      likers.length + reposters.length === 0
        ? messageHTML("Aún no hay interacciones")
        : sectionHTML("Les gustó", likers.map((l) => ({ ...l.profiles, anonymous: l.anonymous === true })), 0) +
          sectionHTML("Lo compartieron", reposters.map((r) => r.profiles), likers.length);

    listEl.addEventListener("click", (e) => {
      const row = e.target.closest("[data-profile]");
      if (!row) return;
      haptic();
      openUserProfile(row.dataset.profile);
    });
  } catch (err) {
    listEl.innerHTML = messageHTML(err.message);
  }
}
