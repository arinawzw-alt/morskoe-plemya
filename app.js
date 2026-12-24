(function () {
  const SUPABASE_URL = window.PORTAL_SUPABASE_URL || "https://YOUR_PROJECT.supabase.co";
  const SUPABASE_ANON_KEY = window.PORTAL_SUPABASE_ANON_KEY || "YOUR_ANON_KEY";

  const STAFF_ROLES = new Set(["admin", "leader", "deputy", "curator", "moderator", "creator"]);
  const EDIT_MODE_KEY = "morskoe_edit_mode_v1";

  function escapeHtml(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isStaffRole(role) {
    return STAFF_ROLES.has(String(role || "").trim().toLowerCase());
  }

  function isEditMode() {
    try {
      return localStorage.getItem(EDIT_MODE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function setEditMode(enabled) {
    const val = Boolean(enabled);
    try {
      localStorage.setItem(EDIT_MODE_KEY, val ? "1" : "0");
    } catch (_) {}
    document.body.classList.toggle("edit-mode", val);
    document.dispatchEvent(new CustomEvent("portal:edit-mode", { detail: { enabled: val } }));
  }

  function createClient() {
    if (window.portal?.supabase) return window.portal.supabase;
    if (!window.supabase || typeof window.supabase.createClient !== "function") return null;
    if (!SUPABASE_URL || SUPABASE_URL.includes("YOUR_PROJECT")) return null;
    return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
  }

  const portal = window.portal || {
    supabase: null,
    user: null,
    profile: null,
    role: "guest",
    ready: Promise.resolve()
  };

  let resolveReady;
  portal.ready = new Promise((res) => { resolveReady = res; });
  window.portal = portal;
  window.escapeHtml = escapeHtml;
  window.isStaffRole = isStaffRole;
  window.isEditMode = isEditMode;
  window.setEditMode = setEditMode;

  function renderHeader(activePage) {
    const header = document.getElementById("site-header");
    if (!header) return;

    const user = portal.user;
    const profile = portal.profile;
    const role = portal.role || profile?.role || "guest";
    const canEdit = Boolean(user && isStaffRole(role));

    const navLinks = [
      { id: "index", label: "Главная", href: "./index.html" },
      { id: "schedule", label: "Расписание", href: "./schedule.html" },
      { id: "medals", label: "Медали", href: "./medals.html" },
      { id: "shop", label: "Магазин", href: "./shop.html" },
      { id: "players", label: "Игроки", href: "./players.html" },
      { id: "profile", label: "Профиль", href: "./profile.html" }
    ];
    if (canEdit) {
      navLinks.push({ id: "admin", label: "Админка", href: "./admin.html" });
    }

    header.innerHTML = `
      <div class="header-inner">
        <a class="brand" href="./index.html">Морское племя</a>
        <nav class="nav">
          ${navLinks.map((l) => `
            <a href="${l.href}" class="${activePage === l.id ? "active" : ""}">${escapeHtml(l.label)}</a>
          `).join("")}
        </nav>
        <div class="header-actions">
          ${canEdit ? `
            <button type="button" class="btn btn-mini" id="toggleEditModeBtn">
              ${isEditMode() ? "Редакторка: ВКЛ" : "Редакторка"}
            </button>
          ` : ""}
          ${user ? `
            <span class="muted">${escapeHtml(profile?.nickname || user.email || "Игрок")}</span>
            <button type="button" class="btn btn-secondary btn-mini" id="logoutBtn">Выйти</button>
          ` : `
            <a class="btn btn-mini" href="./auth.html">Войти</a>
          `}
        </div>
      </div>
    `;

    document.getElementById("toggleEditModeBtn")?.addEventListener("click", () => {
      setEditMode(!isEditMode());
      renderHeader(activePage);
    });

    document.getElementById("logoutBtn")?.addEventListener("click", async () => {
      if (portal.supabase) {
        await portal.supabase.auth.signOut();
      }
      portal.user = null;
      portal.profile = null;
      portal.role = "guest";
      window.location.href = "./auth.html";
    });
  }

  function renderFooter() {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    footer.innerHTML = `
      <div class="footer-inner muted">
        <span>Морское племя · CatWar</span>
        <span>Портал клана</span>
      </div>
    `;
  }

  async function refreshProfile() {
    const sb = portal.supabase;
    const user = portal.user;
    if (!sb || !user) {
      portal.profile = null;
      portal.role = "guest";
      return null;
    }
    const { data, error } = await sb
      .from("profiles")
      .select("id, nickname, catwar_id, role, pearls, avatar_url")
      .eq("id", user.id)
      .maybeSingle();

    if (!error && data) {
      portal.profile = data;
      portal.role = String(data.role || "member").toLowerCase();
    } else {
      portal.role = "member";
    }
    return portal.profile;
  }

  window.refreshPortalProfile = refreshProfile;

  async function initPortalPage(activePage) {
    portal.supabase = createClient();
    setEditMode(isEditMode());

    if (portal.supabase) {
      try {
        const { data } = await portal.supabase.auth.getSession();
        portal.user = data?.session?.user || null;
        if (portal.user) {
          await refreshProfile();
        }
      } catch (err) {
        console.warn("portal auth init:", err);
      }
    }

    renderHeader(activePage);
    renderFooter();

    if (typeof resolveReady === "function") {
      resolveReady(portal);
      resolveReady = null;
    }
    return portal;
  }

  window.initPortalPage = initPortalPage;
})();
