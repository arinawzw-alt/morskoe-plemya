const SUPABASE_URL = "https://mtmrqfyibysvjqtbafxu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-SwmhJtJ8y1_1DSDPklBqA_E0RPjgbb";

const MP_PROFILE_PLAIN_KEY = "mp_profile_plain";
const MP_ROLE_CACHE_KEY = "mp_role_cache_v1";

const STAFF_ROLES = new Set(["создатель"]);

function normalizePortalRole(role) {
  return String(role || "").trim().toLowerCase();
}

function isStaffRole(role) {
  return STAFF_ROLES.has(normalizePortalRole(role));
}

window.STAFF_ROLES = STAFF_ROLES;
window.isStaffRole = isStaffRole;

function readRoleCache(uid) {
  if (!uid) return null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(MP_ROLE_CACHE_KEY) || "null");
    if (raw && raw.uid === uid) return raw;
  } catch (_) {}
  return null;
}

function writeRoleCache(uid, role) {
  if (!uid) return;
  const norm = normalizePortalRole(role);
  try {
    sessionStorage.setItem(MP_ROLE_CACHE_KEY, JSON.stringify({
      uid,
      role: norm,
      isStaff: isStaffRole(norm)
    }));
  } catch (_) {}
}

function clearPortalCaches() {
  try { sessionStorage.removeItem(MP_ROLE_CACHE_KEY); } catch (_) {}
  try {
    localStorage.removeItem("mp_edit_mode");
    localStorage.removeItem("morskoe_shop_owned_v1");
    localStorage.removeItem("morskoe_shop_active_season_v1");
  } catch (_) {}
}

window.isEditMode = function () {
  return window.location.pathname.endsWith("/editor.html") || window.location.pathname.endsWith("editor.html");
};

window.isProfilePlainMode = function () {
  return localStorage.getItem(MP_PROFILE_PLAIN_KEY) === "1";
};

window.setProfilePlainMode = function (enabled) {
  localStorage.setItem(MP_PROFILE_PLAIN_KEY, enabled ? "1" : "0");
  document.body.classList.toggle("profile-plain", Boolean(enabled));
};

window.portal = {
  supabase: null,
  user: null,
  profile: null,
  role: "",
  ready: null
};

try {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    window.portal.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (err) {
  console.warn("Supabase init warning:", err);
}

window.escapeHtml = function (value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

window.normalizeVkUrl = function (raw) {
  const cleaned = String(raw || "").trim().replace(/^https?:\/\/vk\.ru\//i, "https://vk.com/");
  if (!cleaned) return "";
  return /^https?:\/\//i.test(cleaned) ? cleaned : "https://" + cleaned;
};

function syncBodyModeClasses() {
  const canStaff = isStaffRole(window.portal.role || window.portal.profile?.role);
  document.body.classList.toggle("profile-plain", canStaff && window.isProfilePlainMode());
}

window.renderSiteFooter = function () {
  const footer = document.getElementById("site-footer");
  if (!footer) return;
  footer.innerHTML = `
    <div class="footer-title-metal">ОКЕАН, ПОМОГИ</div>
    <div class="footer-credit-sub">создано Лавиной</div>
  `;
};

function renderShell(activePage, cachedMeta = null) {
  const header = document.getElementById("site-header");

  const navItems = [
    { id: "auth", label: "Вход / Регистрация", href: "./auth.html", authOnlyHide: true },
    { id: "home", label: "Главная", href: "./index.html" },
    { id: "profile", label: "Профиль", href: "./profile.html" },
    { id: "players", label: "Игроки", href: "./players.html" },
    { id: "medals", label: "Медали", href: "./medals.html" },
    { id: "shop", label: "Магазин", href: "./shop.html" },
    { id: "schedule", label: "Расписание", href: "./schedule.html" },
    { id: "admin", label: "Админка", href: "./admin.html", adminOnly: true },
    { id: "editor", label: "Редактор", href: "./editor.html", adminOnly: true }
  ];

  const loggedIn = Boolean(window.portal.user || cachedMeta?.uid);
  const effectiveRole = window.portal.role || window.portal.profile?.role || cachedMeta?.role || "";
  const isStaff = isStaffRole(effectiveRole) || Boolean(!window.portal.user && cachedMeta?.isStaff);

  if (header) {
    const linksHtml = navItems
      .filter((item) => {
        if (item.authOnlyHide && loggedIn) return false;
        if (item.adminOnly && !isStaff) return false;
        return true;
      })
      .map((item) => {
        const cls = item.id === activePage ? "nav-link active" : "nav-link";
        return `<a class="${cls}" href="${item.href}">${item.label}</a>`;
      })
      .join("");

    const logoutHtml = loggedIn
      ? `<button type="button" class="subtab-btn" id="portal-logout-btn">Выйти</button>`
      : "";

    header.innerHTML = `
      <div class="nav-wrap">
        <a class="brand" href="./index.html">Морское племя</a>
        <nav id="tabs" aria-label="Навигация по порталу">
          ${linksHtml}
          ${logoutHtml}
        </nav>
      </div>
    `;

    document.getElementById("portal-logout-btn")?.addEventListener("click", async () => {
      clearPortalCaches();
      if (window.portal.supabase) {
        await window.portal.supabase.auth.signOut();
      }
      window.location.href = "./auth.html";
    });
  }

  window.renderSiteFooter();
}

window.initPortalPage = async function (activePage, options = {}) {
  let optimisticMeta = null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(MP_ROLE_CACHE_KEY) || "null");
    if (raw?.uid) optimisticMeta = raw;
  } catch (_) {}

  renderShell(activePage, optimisticMeta);

  if (window.portal.supabase) {
    const { data: { session } } = await window.portal.supabase.auth.getSession();
    const nextUser = session?.user ?? null;

    if (window.portal.user?.id && nextUser?.id && window.portal.user.id !== nextUser.id) {
      clearPortalCaches();
    }
    window.portal.user = nextUser;

    if (nextUser) {
      const cached = readRoleCache(nextUser.id);
      if (cached) {
        window.portal.role = cached.role || "";
        renderShell(activePage, cached);
      }

      const { data } = await window.portal.supabase
        .from("profiles")
        .select("*")
        .eq("id", nextUser.id)
        .maybeSingle();

      window.portal.profile = data ?? null;
      window.portal.role = normalizePortalRole(data?.role);
      writeRoleCache(nextUser.id, window.portal.role);
    } else {
      clearPortalCaches();
      window.portal.profile = null;
      window.portal.role = "";
    }
  }

  const finalStaff = isStaffRole(window.portal.role || window.portal.profile?.role);
  if (options.requireAdmin && !finalStaff) {
    window.location.href = "./index.html";
    return;
  }

  syncBodyModeClasses();
  renderShell(activePage, null);
};
