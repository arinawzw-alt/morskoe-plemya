const SUPABASE_URL = "https://mtmrqfyibysvjqtbafxu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-SwmhJtJ8y1_1DSDPklBqA_E0RPjgbb";

const STAFF_ROLES = new Set([
  "admin",
  "создатель",
  "хранитель моря",
  "командир",
  "глава",
  "ответственный"
]);

function normalizePortalRole(role) {
  return String(role || "").trim().toLowerCase();
}

function isStaffRole(role) {
  return STAFF_ROLES.has(normalizePortalRole(role));
}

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

function renderShell(activePage) {
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");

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
      if (window.portal.supabase) {
        await window.portal.supabase.auth.signOut();
      }
      window.location.href = "./auth.html";
    });
  }

  if (footer) {
    footer.innerHTML = `<div class="ocean-help">ОКЕАН ПОМОГИ</div>`;
  }
}

window.initPortalPage = async function (activePage, options = {}) {
  renderShell(activePage);

  if (window.portal.supabase) {
    const { data: { session } } = await window.portal.supabase.auth.getSession();
    window.portal.user = session?.user ?? null;

    if (window.portal.user) {
      const { data } = await window.portal.supabase
        .from("profiles")
        .select("*")
        .eq("id", window.portal.user.id)
        .maybeSingle();
      window.portal.profile = data ?? null;
      window.portal.role = normalizePortalRole(data?.role);
    } else {
      window.portal.profile = null;
      window.portal.role = "";
    }
  }

  if (options.requireAdmin && !isStaffRole(window.portal.role || window.portal.profile?.role)) {
    window.location.href = "./index.html";
    return;
  }

  renderShell(activePage);
};
