export const SUPABASE_URL = "https://mtmrqfyibysvjqtbafxu.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_-SwmhJtJ8y1_1DSDPklBqA_E0RPjgbb";

const SESSION_KEY = "sea_tribe_session_v1";
const THEME_KEY = "sea_tribe_theme_v1";

export const THEMES = [
  { id: "day", label: "День · Пастель и персик" },
  { id: "night", label: "Ночь · Лавандовое свечение" },
  { id: "pearl", label: "Заводь · Жемчуг и аква" },
  { id: "jellyfish", label: "Глубина · Медузы и неон" },
];

export const STAFF_ROLES = new Set(["creator", "guardian", "commander", "moderator"]);

export function getTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return THEMES.some((x) => x.id === t) ? t : "day";
  } catch {
    return "day";
  }
}

export function setTheme(themeId) {
  const valid = THEMES.some((x) => x.id === themeId) ? themeId : "day";
  try {
    localStorage.setItem(THEME_KEY, valid);
  } catch {}
  document.documentElement.setAttribute("data-theme", valid);
  return valid;
}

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
