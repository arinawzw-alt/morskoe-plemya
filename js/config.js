export const SUPABASE_URL = "https://mtmrqfyibysvjqtbafxu.supabase.co/rest/v1/";
export const SUPABASE_ANON_KEY = "sb_publishable_-SwmhJtJ8y1_1DSDPklBqA_E0RPjgbb";

const SESSION_KEY = "sea_tribe_session_v1";
export const STAFF_ROLES = new Set(["creator", "guardian", "commander", "moderator"]);

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(user) {
  if (!user) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function formatRoleLabel(role) {
  if (role === "creator") return "создатель";
  if (!role || role === "player" || role === "моряк") return "моряк";
  return role;
}

export function isStaff(user) {
  return Boolean(user && !user.is_banned && STAFF_ROLES.has(user.role));
}

export function canEditCms(user) {
  return Boolean(user && !user.is_banned && (user.role === "creator" || user.can_edit_cms));
}
