const SUPABASE_URL = "https://mtmrqfyibysvjqtbafxu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-SwmhJtJ8y1_1DSDPklBqA_E0RPjgbb";

const MP_EDIT_MODE_KEY = "mp_edit_mode";
const MP_PROFILE_PLAIN_KEY = "mp_profile_plain";

const STAFF_ROLES = new Set([
  "создатель"
]);

function normalizePortalRole(role) {
  return String(role || "").trim().toLowerCase();
}

function isStaffRole(role) {
  return STAFF_ROLES.has(normalizePortalRole(role));
}

window.STAFF_ROLES = STAFF_ROLES;
window.isStaffRole = isStaffRole;

window.isEditMode = function () {
  return localStorage.getItem(MP_EDIT_MODE_KEY) === "1";
};

window.setEditMode = function (enabled) {
  localStorage.setItem(MP_EDIT_MODE_KEY, enabled ? "1" : "0");
  document.body.classList.toggle("edit-mode", Boolean(enabled));
};

window.isProfilePlainMode = function () {
  return localStorage.getItem(MP_PROFILE_PLAIN_KEY) === "1";
};

window.setProfilePlainMode = function (enabled) {
  localStorage.setItem(MP_PROFILE_PLAIN_KEY, enabled ? "1" : "0");
  document.body.classList.toggle("profile-plain", Boolean(enabled));
};

let resolvePortalReady;
const portalReadyPromise = new Promise((resolve) => {
  resolvePortalReady = resolve;
});

window.portal = {
  supabase: null,
  user: null,
  profile: null,
  role: "",
  ready: portalReadyPromise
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
  document.body.classList.toggle("edit-mode", canStaff && window.isEditMode());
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
      if (window.portal.supabase) {
        await window.portal.supabase.auth.signOut();
      }
      window.portal.user = null;
      window.portal.profile = null;
      window.portal.role = "";
      window.location.href = "./auth.html";
    });
  }

  window.renderSiteFooter();
}

window.refreshPortalProfile = async function () {
  const sb = window.portal.supabase;
  const user = window.portal.user;
  if (!sb || !user) {
    window.portal.profile = null;
    window.portal.role = "";
    return null;
  }
  const { data } = await sb
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  window.portal.profile = data ?? null;
  window.portal.role = normalizePortalRole(data?.role);
  return window.portal.profile;
};

window.initPortalPage = async function (activePage, options = {}) {
  renderShell(activePage);

  if (window.portal.supabase) {
    const { data: { session } } = await window.portal.supabase.auth.getSession();
    window.portal.user = session?.user ?? null;

    if (window.portal.user) {
      await window.refreshPortalProfile();
    } else {
      window.portal.profile = null;
      window.portal.role = "";
    }
  }

  if (options.requireAdmin && !isStaffRole(window.portal.role || window.portal.profile?.role)) {
    if (typeof resolvePortalReady === "function") {
      resolvePortalReady(window.portal);
      resolvePortalReady = null;
    }
    window.location.href = "./index.html";
    return;
  }

  syncBodyModeClasses();
  renderShell(activePage);

  if (typeof resolvePortalReady === "function") {
    resolvePortalReady(window.portal);
    resolvePortalReady = null;
  }
};
