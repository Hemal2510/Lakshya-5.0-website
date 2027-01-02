export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function readPreference(key: string) {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function savePreference(key: string, enabled: boolean) {
  try {
    sessionStorage.setItem(key, enabled ? "1" : "0");
  } catch {
    // The experience still works when session storage is unavailable.
  }
}

export const INTRO_SEEN_KEY = "lakshya_intro_seen_v1";
export const MUTE_KEY = "lakshya_muted";
