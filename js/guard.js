import {
  THEMES,
  getTheme,
  setTheme,
  getSession,
  clearSession,
  isStaff,
  canEditCms,
} from "./config.js";
import { sbRest, esc } from "./db.js";

const SNAPSHOT_CACHE_KEY = "sea_tribe_snapshot_ts_v1";
const SNAPSHOT_TTL_MS = 30_000;

setTheme(getTheme());

export function requireAuth({ staffOnly = false, cmsOnly = false } = {}) {
  const user = getSession();
  if (!user || user.is_banned) {
    window.location.replace("./index.html");
    return null;
  }
  if (cmsOnly && !canEditCms(user)) {
    window.location.replace("./profile.html");
    return null;
  }
  if (staffOnly && !isStaff(user)) {
    window.location.replace("./profile.html");
    return null;
  }
  return user;
}

function themeOptionsHtml(activeTheme) {
  return THEMES.map(
    (t) => `<option value="${esc(t.id)}" ${t.id === activeTheme ? "selected" : ""}>${esc(t.label)}</option>`
  ).join("");
}

export function renderChrome(activePage) {
  const currentTheme = setTheme(getTheme());
  const user = getSession();
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");

  if (header) {
    if (!user) {
      header.innerHTML = `
        <div class="masthead">
          <div>
            <div class="brand-kicker">Морское племя</div>
            <div class="brand-title"><a href="./index.html">Морское племя</a></div>
          </div>
          <div class="nav-controls">
            <select class="theme-select" id="theme-switcher" aria-label="Выбор оформления">
              ${themeOptionsHtml(currentTheme)}
            </select>
          </div>
        </div>
      `;
    } else {
      const links = [
        ["index.html", "Главная"],
        ["profile.html", "Профиль"],
        ["players.html", "Игроки"],
        ["medals.html", "Медали"],
        ["shop.html", "Магазин"],
      ];
      if (isStaff(user)) links.push(["mod.html", "Модерка", "is-staff"]);
      if (canEditCms(user)) links.push(["editor.html", "Редакторка", "is-staff"]);

      const navHtml = links
        .map(([href, label, cls]) => {
          const active = activePage === href ? "is-active" : "";
          return `<a class="nav-pill ${active} ${cls || ""}" href="./${href}">${label}</a>`;
        })
        .join("");

      header.innerHTML = `
        <div class="masthead">
          <div>
            <div class="brand-title"><a href="./index.html">Морское племя</a></div>
          </div>
          <nav class="nav-pills">${navHtml}</nav>
          <div class="nav-controls">
            <select class="theme-select" id="theme-switcher" aria-label="Выбор оформления">
              ${themeOptionsHtml(currentTheme)}
            </select>
            <div class="nav-user">
              <span>${esc(user.nickname)} <span class="muted">#${esc(user.catwar_id)}</span></span>
              <button type="button" class="btn btn-sm btn-ghost" id="logout-btn">Выйти</button>
            </div>
          </div>
        </div>
      `;

      document.getElementById("logout-btn")?.addEventListener("click", () => {
        clearSession();
        try { sessionStorage.removeItem(SNAPSHOT_CACHE_KEY); } catch {}
        window.location.replace("./index.html");
      });
    }

    document.getElementById("theme-switcher")?.addEventListener("change", (e) => {
      const next = setTheme(e.target.value);
      document.dispatchEvent(new CustomEvent("sea-theme-change", { detail: { theme: next } }));
    });
  }

  if (footer) {
    footer.innerHTML = `
      <div class="colophon">
        <span>ОКЕАН, ПОМОГИ · создано Лавиной</span>
        <span class="mono">Морское племя · 2026</span>
      </div>
    `;
  }

  if (user) refreshUserSnapshot(user);
}

async function refreshUserSnapshot(user) {
  try {
    const lastTs = Number(sessionStorage.getItem(SNAPSHOT_CACHE_KEY) || 0);
    if (Date.now() - lastTs < SNAPSHOT_TTL_MS) return;
    sessionStorage.setItem(SNAPSHOT_CACHE_KEY, String(Date.now()));
  } catch {}

  try {
    const filter = user.id
      ? `profile_id=eq.${encodeURIComponent(user.id)}`
      : `catwar_id=eq.${encodeURIComponent(user.catwar_id)}`;
    const walletRows = await sbRest(`profile_pearl_wallets?${filter}&limit=1`).catch(() => null);
    const wallet = Array.isArray(walletRows) && walletRows[0] ? walletRows[0] : null;

    const pFilter = user.id
      ? `id=eq.${encodeURIComponent(user.id)}`
      : `catwar_id=eq.${encodeURIComponent(user.catwar_id)}`;
    const rows = await sbRest(
      `profiles?${pFilter}&select=id,catwar_id,nickname,role,can_edit_cms,is_banned,pearls,avatar_url,quote,quote_status,vk_url,pending_nickname,pending_avatar_url,pending_quote,profile_review_status&limit=1`
    );
    if (!rows || !rows.length) return;
    const fresh = rows[0];
    if (fresh.is_banned) {
      clearSession();
      window.location.replace("./index.html");
      return;
    }
    const prev = getSession() || {};
    localStorage.setItem("sea_tribe_session_v1", JSON.stringify({ ...prev, ...fresh }));

    const pearlsEl = document.getElementById("balanceValue");
    if (pearlsEl) pearlsEl.textContent = String(wallet ? wallet.available_pearls : (fresh.pearls ?? 0));
    const pendingEl = document.getElementById("pendingPearlsValue");
    if (pendingEl && wallet) {
      pendingEl.textContent = Number(wallet.pending_pearls || 0) > 0 ? `(в обработке +${wallet.pending_pearls})` : "";
    }
  } catch {}
}
