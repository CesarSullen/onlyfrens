const PREFIX = "onlyfrens_cache:";
const HOUR_MS = 60 * 60 * 1000;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key));
  } catch {
    return null;
  }
}

function write(key, data) {
  try {
    localStorage.setItem(
      PREFIX + key,
      JSON.stringify({ data, savedAt: Date.now() }),
    );
  } catch {}
}

export function cacheGet(key) {
  return read(key)?.data ?? null;
}

// Changes a stored entry in place and keeps its age, so a cached screen can follow a local edit.
export function cacheUpdate(key, update) {
  const entry = read(key);
  if (!entry) return;

  try {
    localStorage.setItem(
      PREFIX + key,
      JSON.stringify({ data: update(entry.data) ?? entry.data, savedAt: entry.savedAt }),
    );
  } catch {}
}

export function cacheDelete(...keys) {
  keys.forEach((key) => {
    if (!key.endsWith("*")) {
      localStorage.removeItem(PREFIX + key);
      return;
    }
    const prefix = PREFIX + key.slice(0, -1);
    Object.keys(localStorage)
      .filter((stored) => stored.startsWith(prefix))
      .forEach((stored) => localStorage.removeItem(stored));
  });
}

export function cacheMarkStale(...keys) {
  keys.forEach((key) => {
    const names = key.endsWith("*")
      ? Object.keys(localStorage)
          .filter((stored) => stored.startsWith(PREFIX + key.slice(0, -1)))
          .map((stored) => stored.slice(PREFIX.length))
      : [key];

    names.forEach((name) => {
      const entry = read(name);
      if (entry)
        localStorage.setItem(
          PREFIX + name,
          JSON.stringify({ ...entry, savedAt: 0 }),
        );
    });
  });
}

export function clearCache() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => localStorage.removeItem(key));
}

// Posts last 24, 48 or 72 hours depending on what the author chose; reposts always last 24.
export function livePosts(posts) {
  const now = Date.now();
  return posts.filter((post) => {
    const hours = post.is_repost ? 24 : post.post_content?.lifetime_hours ?? 24;
    return new Date(post.created_at).getTime() > now - hours * HOUR_MS;
  });
}

// Two callers asking for the same key at once share one request.
const inflight = new Map();

function fetchOnce(key, fetcher) {
  if (!inflight.has(key)) {
    inflight.set(key, fetcher().finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}

// Warms the cache without touching the screen.
export function prefetch(key, fetcher, maxAgeMs = 60_000) {
  return loadWithCache(key, fetcher, () => {}, maxAgeMs).catch(() => {});
}

export async function loadWithCache(key, fetcher, onData, maxAgeMs = 60_000) {
  const cached = read(key);

  if (cached) {
    onData(cached.data, { cached: true });
    if (Date.now() - cached.savedAt < maxAgeMs) return;
  }

  try {
    const data = await fetchOnce(key, fetcher);
    write(key, data);
    if (!cached || JSON.stringify(cached.data) !== JSON.stringify(data)) {
      onData(data, { cached: false });
    }
  } catch (err) {
    if (!cached) throw err;
  }
}
