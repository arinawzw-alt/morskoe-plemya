const SUPABASE_URL = "https://mtmrqfyibysvjqtbafxu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-SwmhJtJ8y1_1DSDPklBqA_E0RPjgbb";

const MP_EDIT_MODE_KEY = "mp_edit_mode";
const MP_PROFILE_PLAIN_KEY = "mp_profile_plain";
const MP_LAST_UID_KEY = "mp_last_user_id";

const USER_SCOPED_STORAGE_KEYS = [
  "morskoe_shop_owned_v1",
  "morskoe_shop_active_season_v1"
];

const STAFF_ROLES = new Set(["создатель"]);

function normalizePortalRole(role) {
  return String(role || "").trim().toLowerCase();
}

function isStaffRole(role) {
  return STAFF_ROLES.has(normalizePortalRole(role));
}

window.STAFF_ROLES = STAFF_ROLES;
window.isStaffRole = isStaffRole;

function clearUserScopedCache() {
  for (const k of USER_SCOPED_STORAGE_KEYS) {
    try { localStorage.removeItem(k); } catch (_) {}
  }
}

window.isEditMode = () => localStorage.getItem(MP_EDIT_MODE_KEY) === "1";

window.setEditMode = (enabled) => {
  localStorage.setItem(MP_EDIT_MODE_KEY, enabled ? "1" : "0");
  document.body.classList.toggle("edit-mode", Boolean(enabled));
};

window.isProfilePlainMode = () => localStorage.getItem(MP_PROFILE_PLAIN_KEY) === "1";

window.setProfilePlainMode = (enabled) => {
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

window.escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

window.normalizeVkUrl = (raw) => {
  const cleaned = String(raw || "").trim().replace(/^https?:\/\/vk\.ru\//i, "https://vk.com/");
  if (!cleaned) return "";
  return /^https?:\/\//i.test(cleaned) ? cleaned : "https://" + cleaned;
};

function syncBodyModeClasses() {
  const canStaff = isStaffRole(window.portal.role || window.portal.profile?.role);
  document.body.classList.toggle("edit-mode", canStaff && window.isEditMode());
  document.body.classList.toggle("profile-plain", canStaff && window.isProfilePlainMode());
}

window.renderSiteFooter = () => {
  const footer = document.getElementById("site-footer");
  if (!footer) return;
  footer.innerHTML = `
    <div class="footer-title-metal">ОКЕАН, ПОМОГИ</div>
    <div class="footer-credit-sub">создано Лавиной</div>
  `;
};

function renderShell(activePage) {
  const header = document.getElementById("site-header");

  const navItems = [
    { id: "auth", label: "Вход / Регистрация", href: "./auth.html", authOnlyHide: true },
    { id: "home", label: "Главная", href: "./index.html" },
    { id: "profile", label: "Профиль", href: "./profile.html" },
    { id: "players", label: "Игроки", href: "./players.html" },
    { id: "medals", label: "Медали", href: "./medals.html" },
    { id: "shop", label: "Магазин", href: "./shop.html" },
    { id: "schedule", label: "Расписание", href: "./schedule.html" },
    { id: "admin", label: "Админка", href: "./admin.html", adminOnly: true }
  ];

  const loggedIn = Boolean(window.portal.user);
  const isStaff = isStaffRole(window.portal.role || window.portal.profile?.role);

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

    const editToggleHtml = isStaff
      ? `<button type="button" class="subtab-btn ${window.isEditMode() ? "active" : ""}" id="portal-edit-toggle-btn">Редактор: ${window.isEditMode() ? "вкл" : "выкл"}</button>`
      : "";

    const logoutHtml = loggedIn
      ? `<button type="button" class="subtab-btn" id="portal-logout-btn">Выйти</button>`
      : "";

    header.innerHTML = `
      <div class="nav-wrap">
        <a class="brand" href="./index.html">Морское племя</a>
        <nav id="tabs" aria-label="Навигация по порталу">
          ${linksHtml}
          ${editToggleHtml}
          ${logoutHtml}
        </nav>
      </div>
    `;

    document.getElementById("portal-edit-toggle-btn")?.addEventListener("click", () => {
      const next = !window.isEditMode();
      window.setEditMode(next);
      syncBodyModeClasses();
      renderShell(activePage);
      document.dispatchEvent(new CustomEvent("portal:edit-mode-change", { detail: { enabled: next } }));
    });

    document.getElementById("portal-logout-btn")?.addEventListener("click", async () => {
      clearUserScopedCache();
      localStorage.removeItem(MP_LAST_UID_KEY);
      if (window.portal.supabase) {
        await window.portal.supabase.auth.signOut();
      }
      window.location.href = "./auth.html";
    });
  }

  window.renderSiteFooter();
}

async function hydratePortalSession() {
  const sb = window.portal.supabase;
  if (!sb) return;

  const { data: { session } } = await sb.auth.getSession();
  const nextUser = session?.user ?? null;
  const prevUid = localStorage.getItem(MP_LAST_UID_KEY) || "";

  if (!nextUser && prevUid) {
    clearUserScopedCache();
    localStorage.removeItem(MP_LAST_UID_KEY);
  } else if (nextUser && prevUid && prevUid !== nextUser.id) {
    clearUserScopedCache();
  }

  window.portal.user = nextUser;

  if (nextUser) {
    localStorage.setItem(MP_LAST_UID_KEY, nextUser.id);
    const { data } = await sb
      .from("profiles")
      .select("*")
      .eq("id", nextUser.id)
      .maybeSingle();
    window.portal.profile = data ?? null;
    window.portal.role = normalizePortalRole(data?.role);
  } else {
    window.portal.profile = null;
    window.portal.role = "";
  }
}

window.initPortalPage = async (activePage, options = {}) => {
  renderShell(activePage);
  await hydratePortalSession();

  if (options.requireAdmin && !isStaffRole(window.portal.role || window.portal.profile?.role)) {
    window.location.href = "./index.html";
    return null;
  }

  syncBodyModeClasses();
  renderShell(activePage);

  if (window.portal.supabase && !window.portal._authBound) {
    window.portal._authBound = true;
    window.portal.supabase.auth.onAuthStateChange(async (event) => {
      if (event === "SIGNED_OUT") {
        clearUserScopedCache();
        localStorage.removeItem(MP_LAST_UID_KEY);
      }
      await hydratePortalSession();
      syncBodyModeClasses();
      renderShell(activePage);
      document.dispatchEvent(new CustomEvent("portal:session-change", {
        detail: { event, user: window.portal.user, profile: window.portal.profile }
      }));
    });
  }

  return window.portal.profile;
};
