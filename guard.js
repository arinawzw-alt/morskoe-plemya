import { getSession, clearSession, isStaff, canEditCms } from "./config.js";
import { sbRest, esc } from "./db.js";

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

export function renderChrome(activePage) {
  const user = getSession();
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");

  if (header) {
    if (!user) {
      header.innerHTML = `
        <div class="masthead">
          <div>
            <div class="brand-kicker">Судовой альманах · закрытый доступ</div>
            <div class="brand-title"><a href="./index.html">Морское племя</a></div>
          </div>
          <div class="nav-user">
            <span class="stamp stamp-warn">Гость · только главная</span>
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
          return `<a class="nav-link ${active} ${cls || ""}" href="./${href}">${label}</a>`;
        })
        .join("");

      header.innerHTML = `
        <div class="masthead">
          <div>
            <div class="brand-kicker">Судовой альманах · ${esc(user.role)}</div>
            <div class="brand-title"><a href="./index.html">Морское племя</a></div>
          </div>
          <nav class="nav-bookmarks">${navHtml}</nav>
          <div class="nav-user">
            <span>${esc(user.nickname)} <span class="muted">#${esc(user.catwar_id)}</span></span>
            <button type="button" class="btn btn-sm btn-ghost" id="logout-btn">Выйти</button>
          </div>
        </div>
      `;

      document.getElementById("logout-btn")?.addEventListener("click", () => {
        clearSession();
        window.location.replace("./index.html");
      });
    }
  }

  if (footer) {
    footer.innerHTML = `
      <div class="colophon">
        <span>ОКЕАН, ПОМОГИ · создано Лавиной</span>
        <span class="mono">Морское племя · Supabase</span>
      </div>
    `;
  }

  if (user) {
    refreshUserSnapshot(user.id);
  }
}

async function refreshUserSnapshot(userId) {
  try {
    const rows = await sbRest(
      `profiles?id=eq.${encodeURIComponent(userId)}&select=id,catwar_id,nickname,role,can_edit_cms,is_banned,pearls,avatar_url,quote`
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
    if (pearlsEl) pearlsEl.textContent = String(fresh.pearls ?? 0);
  } catch {
    // Ignore transient network errors during background sync
  }
}
