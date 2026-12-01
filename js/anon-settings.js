import { updateSettings } from "./api.js";
import { cacheGet, cacheUpdate } from "./cache.js";

// The three private anonymity preferences: anon_likes, anon_comments and anon_posts.
export function getAnonSetting(name) {
  return cacheGet("profile")?.profile?.settings?.[name] ?? false;
}

function storeSetting(name, value) {
  cacheUpdate("profile", (data) => {
    if (!data?.profile) return data;
    return { ...data, profile: { ...data.profile, settings: { ...data.profile.settings, [name]: value } } };
  });
}

// Updates the cached profile first so every screen reads the new value right away, and restores it if the server refuses.
export async function setAnonSetting(name, value) {
  const previous = getAnonSetting(name);
  storeSetting(name, value);

  try {
    await updateSettings({ [name]: value });
  } catch (err) {
    storeSetting(name, previous);
    throw err;
  }
}
