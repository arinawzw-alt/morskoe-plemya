import { clearSession, getSession, getTheme, setTheme } from "./config.js";
import { sbRest } from "./db.js";

const SNAPSHOT_CACHE_KEY = "sea_tribe_snapshot_ts_v1";
const SNAPSHOT_TTL_MS = 30000;
const WALLET_MISSING_KEY = "sea_tribe_wallets_missing_v1";

const ROLE_LABELS = {
  creator: "СОЗДАТЕЛЬ",
  guardian: "ХРАНИТЕЛЬ",
  commander: "КОМАНДИР",
  moderator: "МОДЕРАТОР",
  player: "МОРЯК",
  "моряк": "МОРЯК",
};

const THEMES = [
  { id: "day", label: "День · Пастель и персик" },
  { id: "night", label: "Ночь · Глубокий риф" },
  { id: "pearl", label: "Жемчуг · Перламутр и лёд" },
  { id: "jellyfish", label: "Медузы · Неоновая бездна" },
];

const NAV_ITEMS = [
  { href: "./index.html", label: "Главная", page: "index.html" },
  { href: "./profile.html", label: "Профиль", page: "profile.html" },
  { href: "./players.html", label: "Игроки", page: "players.html" },
  { href: "./medals.html", label: "Медали", page: "medals.html" },
  { href: "./shop.html", label: "Магазин", page: "shop.html" },
  { href: "./mod.html", label: "Модерка", page: "mod.html", staffOnly: true },
  { href: "./editor.html", label: "Редакторка", page: "editor.html", cmsOnly: true },
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function themeOptionsHtml(currentTheme) {
  const valid = THEMES.some((t) => t.id === currentTheme) ? currentTheme : "day";
  return THEMES.map(
    (t) => `<option value="${t.id}" ${t.id === valid ? "selected" : ""}>${t.label}</option>`
  ).join("");
}

function isStaff(user) {
  const role = String(user?.role || "").toLowerCase();
  return ["creator", "guardian", "commander", "moderator"].includes(role);
}

function canEditCms(user) {
  const role = String(user?.role || "").toLowerCase();
  return role === "creator" || Boolean(user?.can_edit_cms);
}

export function requireAuth() {
  const session = getSession();
  if (!session || session.is_banned) {
    window.location.replace("./index.html");
    return null;
  }
  return session;
}

async function refreshUserSnapshot(user) {
  try {
    const lastTs = Number(sessionStorage.getItem(SNAPSHOT_CACHE_KEY) || 0);
    if (Date.now() - lastTs < SNAPSHOT_TTL_MS) return;
    sessionStorage.setItem(SNAPSHOT_CACHE_KEY, String(Date.now()));
  } catch {}

  try {
    const filter = user.id
      ? `id=eq.${encodeURIComponent(user.id)}`
      : `catwar_id=eq.${encodeURIComponent(user.catwar_id)}`;

    const rows = await sbRest(
      `profiles?${filter}&select=id,catwar_id,nickname,role,can_edit_cms,is_banned,pearls,avatar_url,quote,quote_status,vk_url,pending_nickname,pending_avatar_url,pending_quote,profile_review_status&limit=1`
    );
    if (!Array.isArray(rows) || !rows.length) return;

    const fresh = rows[0];
    if (fresh.is_banned) {
      clearSession();
      window.location.replace("./index.html");
      return;
    }

    const prev = getSession() || {};
    localStorage.setItem("sea_tribe_session_v1", JSON.stringify({ ...prev, ...fresh }));

    let wallet = null;
    let skipWallet = false;
    try {
      skipWallet = sessionStorage.getItem(WALLET_MISSING_KEY) === "1";
    } catch {}

    if (!skipWallet && fresh.id) {
      try {
        const walletRows = await sbRest(
          `profile_pearl_wallets?profile_id=eq.${encodeURIComponent(fresh.id)}&limit=1`
        );
        wallet = Array.isArray(walletRows) && walletRows[0] ? walletRows[0] : null;
      } catch (err) {
        const msg = String(err?.message || "");
        if (msg.includes("404") || msg.includes("не готов") || msg.includes("PGRST205")) {
          try {
            sessionStorage.setItem(WALLET_MISSING_KEY, "1");
          } catch {}
        }
      }
    }

    const pearlsEl = document.getElementById("balanceValue");
    if (pearlsEl) {
      pearlsEl.textContent = String(wallet ? wallet.available_pearls : fresh.pearls ?? 0);
    }
    const pendingEl = document.getElementById("pendingPearlsValue");
    if (pendingEl && wallet) {
      pendingEl.textContent =
        Number(wallet.pending_pearls || 0) > 0 ? `(в обработке +${wallet.pending_pearls})` : "";
    }
  } catch {}
}

export function renderChrome(activePage = "index.html") {
  const rawTheme = getTheme();
  const currentTheme = THEMES.some((t) => t.id === rawTheme) ? rawTheme : "day";
  setTheme(currentTheme);

  const user = getSession();
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");

  if (header) {
    if (!user || user.is_banned) {
      header.innerHTML = `
        <div class="masthead masthead--guest">
          <div>
            <div class="brand-kicker">Портал клана</div>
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
      const navHtml = NAV_ITEMS.filter((item) => {
        if (item.staffOnly && !isStaff(user)) return false;
        if (item.cmsOnly && !canEditCms(user)) return false;
        return true;
      })
        .map((item) => {
          const classes = ["nav-pill"];
          if (item.page === activePage) classes.push("is-active");
          if (item.staffOnly || item.cmsOnly) classes.push("is-staff");
          return `<a class="${classes.join(" ")}" href="${item.href}">${item.label}</a>`;
        })
        .join("");

      const roleLabel = ROLE_LABELS[String(user.role || "моряк").toLowerCase()] || "МОРЯК";

      header.innerHTML = `
        <div class="masthead">
          <div class="masthead-bar">
            <div>
              <div class="brand-kicker">Портал клана</div>
              <div class="brand-title"><a href="./index.html">Морское племя</a></div>
            </div>
            <nav class="nav-pills" aria-label="Навигация портала">
              ${navHtml}
            </nav>
          </div>
          <div class="masthead-meta">
            <div class="nav-controls">
              <select class="theme-select" id="theme-switcher" aria-label="Выбор оформления">
                ${themeOptionsHtml(currentTheme)}
              </select>
              <div class="nav-user">
                <strong>${escapeHtml(user.nickname || "Участник")}</strong>
                <span class="muted mono">#${escapeHtml(user.catwar_id || "—")}</span>
                <span class="role-pill">${escapeHtml(roleLabel)}</span>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" id="logout-btn">Выйти</button>
            </div>
          </div>
        </div>
      `;
    }

    const switcher = document.getElementById("theme-switcher");
    if (switcher) {
      switcher.addEventListener("change", (e) => {
        setTheme(e.target.value);
      });
    }

    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        clearSession();
        window.location.replace("./index.html");
      });
    }
  }

  if (footer) {
    footer.innerHTML = `
      <div class="colophon">
        <span>ОКЕАН ПОМОГИ · создано Лавиной</span>
        <span>Морское племя · 2026</span>
      </div>
    `;
  }

  if (user && !user.is_banned) {
    refreshUserSnapshot(user);
  }
}
