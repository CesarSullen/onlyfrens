import { API_BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { cacheDelete, cacheMarkStale, clearCache } from "./cache.js";

const TOKEN_KEY = "onlyfrens_token";
const REFRESH_KEY = "onlyfrens_refresh_token";
const EXPIRES_KEY = "onlyfrens_expires_at";
const REFRESH_MARGIN_SECONDS = 60;
const SESSION_EXPIRED_EVENT = "onlyfrens:session-expired";

let sessionExpired = false;

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function setSession({ access_token, refresh_token, expires_at, expires_in }) {
  sessionExpired = false;
  localStorage.setItem(TOKEN_KEY, access_token);
  if (refresh_token) localStorage.setItem(REFRESH_KEY, refresh_token);
  const expiresAt = expires_at ?? Math.floor(Date.now() / 1000) + expires_in;
  localStorage.setItem(EXPIRES_KEY, String(expiresAt));
}

function getUserId() {
  try {
    const payload = getToken().split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).sub;
  } catch {
    return null;
  }
}

function clearToken() {
  [TOKEN_KEY, REFRESH_KEY, EXPIRES_KEY].forEach((key) =>
    localStorage.removeItem(key),
  );
  clearCache();
}

function expireSession() {
  clearToken();
  if (sessionExpired) return;
  sessionExpired = true;
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

function isExpiring() {
  const expiresAt = Number(localStorage.getItem(EXPIRES_KEY));
  return (
    expiresAt > 0 && Date.now() / 1000 >= expiresAt - REFRESH_MARGIN_SECONDS
  );
}

let refreshing = null;

function refreshSession() {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return Promise.resolve(false);

  refreshing ??= fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    },
  )
    .then(async (response) => {
      if (response.ok) {
        setSession(await response.json());
        return true;
      }
      if (response.status >= 400 && response.status < 500) clearToken();
      return false;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });

  return refreshing;
}

async function apiFetch(path, options = {}, isRetry = false) {
  if (isExpiring()) await refreshSession();

  const token = getToken();

  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });

    if (response.status === 401) {
      if (!isRetry && (await refreshSession())) {
        return apiFetch(path, options, true);
      }

      if (isRetry || !getToken() || !localStorage.getItem(REFRESH_KEY))
        expireSession();
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const error = new Error(data?.error ?? "Algo salió mal");
      error.status = response.status;
      throw error;
    }

    return data;
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error("No hay conexión con el servidor");
    }
    throw err;
  }
}

async function mutate(path, options, { drop = [], stale = [] } = {}) {
  const result = await apiFetch(path, options);
  cacheDelete(...drop);
  cacheMarkStale(...stale);
  window.dispatchEvent(new Event("onlyfrens:mutated"));
  return result;
}

function getBadges() {
  return apiFetch("/badges");
}

function markAllNotificationsRead(options = {}) {
  return mutate("/notifications/read-all", { method: "POST", ...options }, { drop: ["notifications"] });
}

function getPushKey() {
  return apiFetch("/push/key");
}

function savePushSubscription(subscription) {
  return apiFetch("/push/subscribe", { method: "POST", body: JSON.stringify(subscription) });
}

function deletePushSubscription(endpoint) {
  return apiFetch("/push/subscribe", { method: "DELETE", body: JSON.stringify({ endpoint }) });
}

async function getInteractions(postId) {
  const [likes, reposts] = await Promise.all([
    apiFetch(`/posts/${postId}/like`),
    apiFetch(`/posts/${postId}/repost`),
  ]);
  return { likers: likes.likers ?? [], reposters: reposts.reposters ?? [] };
}

function searchAccounts(query) {
  return apiFetch(`/friends/search?q=${encodeURIComponent(query)}`);
}

function getRewards() {
  return apiFetch("/rewards");
}

function claimStoxMac() {
  return apiFetch("/rewards/stox_mac/claim", { method: "POST" });
}

function searchHashtags(query) {
  return apiFetch(`/hashtags?q=${encodeURIComponent(query)}`);
}

function getFollowedHashtags() {
  return apiFetch("/hashtags/followed");
}

function getHashtag(tag) {
  return apiFetch(`/hashtags/${encodeURIComponent(tag)}`);
}

// inFeed: also show this hashtag's posts in the home feed.
function followHashtag(tag, { inFeed } = {}) {
  return mutate(
    `/hashtags/${encodeURIComponent(tag)}/follow`,
    { method: "POST", body: inFeed === undefined ? undefined : JSON.stringify({ in_feed: inFeed }) },
    { stale: ["feed"] },
  );
}

function unfollowHashtag(tag) {
  return mutate(`/hashtags/${encodeURIComponent(tag)}/follow`, { method: "DELETE" }, { stale: ["feed"] });
}

function likeComment(postId, commentId, { anonymous = false } = {}) {
  return apiFetch(`/posts/${postId}/comments/${commentId}/like`, {
    method: "POST",
    body: JSON.stringify({ anonymous }),
  });
}

function unlikeComment(postId, commentId) {
  return apiFetch(`/posts/${postId}/comments/${commentId}/like`, { method: "DELETE" });
}

function getSuggestions() {
  return apiFetch("/friends/suggestions");
}

function getUserPosts(username) {
  return apiFetch(`/profile/${encodeURIComponent(username)}/posts`);
}

function getUserProfile(username) {
  return apiFetch(`/profile/${encodeURIComponent(username)}`);
}

function getFeed(before) {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return apiFetch(`/posts${query}`, { method: "GET" });
}

function getPost(postId) {
  return apiFetch(`/posts/${postId}`, { method: "GET" });
}

function deletePost(postId, options = {}) {
  return mutate(
    `/posts/${postId}`,
    { method: "DELETE", ...options },
    { drop: ["feed", "ownPosts", "profile", "thoughts"], stale: ["user:*"] },
  );
}

function createPost(body) {
  return mutate(
    "/posts",
    { method: "POST", body: JSON.stringify(body) },
    { drop: body.is_thought ? ["feed", "ownPosts", "profile", "thoughts"] : ["feed", "ownPosts"], stale: ["user:*"] },
  );
}

// Marks one of the user's own text posts as their thought, or unmarks it.
function setThought(postId, isThought) {
  return mutate(
    `/posts/${postId}/thought`,
    { method: "PUT", body: JSON.stringify({ is_thought: isThought }) },
    { drop: ["feed", "ownPosts", "profile", "thoughts"], stale: ["user:*"] },
  );
}

function searchMusic(query) {
  return apiFetch(`/music/search?q=${encodeURIComponent(query)}`, { method: "GET" });
}

function getThoughts() {
  return apiFetch("/thoughts", { method: "GET" });
}

function editPost(postId, text) {
  return mutate(
    `/posts/${postId}`,
    { method: "PUT", body: JSON.stringify({ text_content: text }) },
    { drop: ["feed", "ownPosts", "profile", "thoughts"], stale: ["user:*"] },
  );
}

function getFriends() {
  return apiFetch("/friends", { method: "GET" });
}

function addFriend(username) {
  return mutate(
    "/friends/add",
    { method: "POST", body: JSON.stringify({ username }) },
    { drop: ["friends", "suggestions"] },
  );
}

function acceptFriendRequest(requestId) {
  return mutate(
    `/friends/${requestId}/accept`,
    { method: "POST" },
    { drop: ["friends", "feed", "notifications", "profile", "suggestions", "user:*"] },
  );
}

function removeFriend(requestId, options = {}) {
  return mutate(
    `/friends/${requestId}`,
    { method: "DELETE", ...options },
    { drop: ["friends", "feed", "profile", "suggestions", "user:*"] },
  );
}

function createProfile(body) {
  return apiFetch("/profile", { method: "POST", body: JSON.stringify(body) });
}

// Phone accounts add a real email here: the usual confirmation link can't reach their internal one.
function setAccountEmail(email) {
  return apiFetch("/auth/email", { method: "PUT", body: JSON.stringify({ email }) });
}

function getProfile() {
  return apiFetch("/profile", { method: "GET" });
}

function getOwnPosts() {
  return apiFetch("/profile/posts", { method: "GET" });
}

function updateProfile(body) {
  return mutate(
    "/profile",
    { method: "PUT", body: JSON.stringify(body) },
    { drop: ["profile"], stale: ["feed", "ownPosts", "user:*"] },
  );
}

// The caller keeps the cached profile in sync, so nothing is dropped here.
function updateSettings(body) {
  return apiFetch("/settings", { method: "PUT", body: JSON.stringify(body) });
}

function likePost(postId, { anonymous = false } = {}) {
  return mutate(
    `/posts/${postId}/like`,
    { method: "POST", body: JSON.stringify({ anonymous }) },
    { stale: ["feed", "ownPosts", "user:*"] },
  );
}

function unlikePost(postId) {
  return mutate(
    `/posts/${postId}/like`,
    { method: "DELETE" },
    { stale: ["feed", "ownPosts", "user:*"] },
  );
}

function getLikes(postId) {
  return apiFetch(`/posts/${postId}/like`, { method: "GET" });
}

function getComments(postId) {
  return apiFetch(`/posts/${postId}/comments`, { method: "GET" });
}

function createComment(postId, textContent, { anonymous = false } = {}) {
  return mutate(
    `/posts/${postId}/comments`,
    { method: "POST", body: JSON.stringify({ text_content: textContent, anonymous }) },
    { stale: ["feed", "ownPosts", "user:*"] },
  );
}

function repost(postId) {
  return mutate(
    `/posts/${postId}/repost`,
    { method: "POST" },
    { drop: ["feed", "ownPosts"], stale: ["user:*"] },
  );
}

function undoRepost(postId) {
  return mutate(
    `/posts/${postId}/repost`,
    { method: "DELETE" },
    { drop: ["feed", "ownPosts"], stale: ["user:*"] },
  );
}

function getRepostCount(postId) {
  return apiFetch(`/posts/${postId}/repost`, { method: "GET" });
}

function uploadImage(file, { anonymous = false } = {}) {
  const token = getToken();
  const formData = new FormData();
  formData.append("image", file);
  if (anonymous) formData.append("anonymous", "true");

  return fetch(`${API_BASE_URL}/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  }).then(async (response) => {
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(data?.error ?? "No se pudo subir la imagen");
    return data;
  });
}

function deleteUploadedImage(url) {
  return apiFetch("/upload", { method: "DELETE", body: JSON.stringify({ url }) });
}

function getNotifications() {
  return apiFetch("/notifications", { method: "GET" });
}

function markNotificationRead(notificationId) {
  return mutate(
    `/notifications/${notificationId}/read`,
    { method: "POST" },
    { stale: ["notifications"] },
  );
}

// Visit counter shared with the other projects. Failures never reach the person.
function trackProjectActivity(projectName) {
  apiFetch("/track", {
    method: "POST",
    body: JSON.stringify({ projectName }),
  }).catch(() => {});
}

export {
  getToken,
  trackProjectActivity,
  getUserId,
  getInteractions,
  getBadges,
  markAllNotificationsRead,
  getPushKey,
  savePushSubscription,
  deletePushSubscription,
  getUserProfile,
  getUserPosts,
  getSuggestions,
  searchAccounts,
  likeComment,
  unlikeComment,
  getRewards,
  claimStoxMac,
  searchHashtags,
  getFollowedHashtags,
  getHashtag,
  followHashtag,
  unfollowHashtag,
  setSession,
  clearToken,
  getFeed,
  getPost,
  createPost,
  setThought,
  getThoughts,
  searchMusic,
  editPost,
  deletePost,
  getFriends,
  addFriend,
  acceptFriendRequest,
  removeFriend,
  getProfile,
  createProfile,
  setAccountEmail,
  getOwnPosts,
  updateProfile,
  updateSettings,
  likePost,
  unlikePost,
  getLikes,
  getComments,
  createComment,
  repost,
  undoRepost,
  getRepostCount,
  uploadImage,
  deleteUploadedImage,
  getNotifications,
  markNotificationRead,
};
