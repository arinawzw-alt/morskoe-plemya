export const SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
export const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';

export const STAFF_ROLES = ['creator', 'guardian', 'commander', 'moderator'];
export const CMS_ROLES = ['creator', 'guardian', 'commander'];

export function getSessionUser() {
  try { return JSON.parse(sessionStorage.getItem('sea_user') || 'null'); }
  catch { return null; }
}

export function setSessionUser(user) {
  sessionStorage.setItem('sea_user', JSON.stringify(user));
}

export function clearSessionUser() {
  sessionStorage.removeItem('sea_user');
}

export function canAccessMod(user) {
  return !!user && !user.is_banned && STAFF_ROLES.includes(user.role);
}

export function canAccessEditor(user) {
  return !!user && !user.is_banned && (CMS_ROLES.includes(user.role) || user.can_edit_cms);
}
