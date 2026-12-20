<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Морское племя — Медали</title>
  <link rel="stylesheet" href="./style.css" />
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script src="./app.js"></script>
  <script src="./js/edit-medals.js" defer></script>
  <style>
    .medals-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
      gap: 12px;
      margin-top: 12px;
    }

    .medal-card {
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 12px;
      background: rgba(255, 255, 255, 0.78);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .medal-head {
      display: flex;
      gap: 10px;
      align-items: center;
    }

    .medal-icon {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      object-fit: cover;
      background: rgba(246, 231, 239, 0.9);
      border: 1px solid var(--border);
      flex-shrink: 0;
      display: grid;
      place-items: center;
      font-size: 1.2rem;
    }

    .medal-tiers {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      font-size: 0.75rem;
    }

    .medal-tier {
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(232, 245, 250, 0.95);
      border: 1px solid rgba(75, 137, 168, 0.3);
    }

    .medal-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-top: auto;
      padding-top: 6px;
    }
  </style>
</head>
<body>
  <header id="site-header"></header>
  <main>
    <div class="card">
      <h2>Медали Морского племени</h2>
      <p class="muted" id="medals-status">Загрузка каталога медалей...</p>
      <div id="medals-list" class="medals-grid"></div>
    </div>

    <div id="medal-editor-panel" style="display:none;"></div>
  </main>
  <footer id="site-footer"></footer>
  <script>
    const MEDAL_TABLES = ["medals", "medals_catalog", "medal_types"];

    function safeEsc(v) {
      if (typeof escapeHtml === "function") return escapeHtml(v);
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    async function waitSupabase(timeoutMs = 5000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (window.portal?.supabase) return window.portal.supabase;
        await new Promise((r) => setTimeout(r, 100));
      }
      return window.portal?.supabase || null;
    }

    function drawMedals(rows) {
      const container = document.getElementById("medals-list");
      if (!container) return;

      if (!rows.length) {
        container.innerHTML = `<p class="muted">Медали пока не добавлены.</p>`;
        return;
      }

      container.innerHTML = rows.map((m) => {
        const title = m.title || m.name || `Медаль #${m.id}`;
        const desc = m.description || m.rule || m.rules || "";
        const iconUrl = m.icon_url || m.image_url || "";
        const tiers = [
          m.tier1_req ? `I: ${m.tier1_req}` : "",
          m.tier2_req ? `II: ${m.tier2_req}` : "",
          m.tier3_req ? `III: ${m.tier3_req}` : ""
        ].filter(Boolean);

        const iconHtml = iconUrl
          ? `<img class="medal-icon" src="${safeEsc(iconUrl)}" alt="${safeEsc(title)}" onerror="this.style.display='none'" />`
          : `<div class="medal-icon">🏅</div>`;

        const tiersHtml = tiers.length
          ? `<div class="medal-tiers">${tiers.map((t) => `<span class="medal-tier">${safeEsc(t)}</span>`).join("")}</div>`
          : "";

        return `
          <article class="medal-card">
            <div class="medal-head">
              ${iconHtml}
              <div>
                <strong>${safeEsc(title)}</strong>
              </div>
            </div>
            ${desc ? `<p style="margin:0;font-size:0.86rem;line-height:1.35;">${safeEsc(desc)}</p>` : ""}
            ${tiersHtml}
            <div class="medal-actions">
              <button type="button" class="subtab-btn" data-medal-edit-id="${safeEsc(m.id)}" style="display:none;padding:4px 10px;font-size:0.78rem;">
                Править
              </button>
            </div>
          </article>
        `;
      }).join("");

      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    }

    async function renderMedals(preloadedRows = null) {
      const status = document.getElementById("medals-status");
      if (Array.isArray(preloadedRows)) {
        drawMedals(preloadedRows);
        if (status) status.textContent = `Медалей в каталоге: ${preloadedRows.length}`;
        return;
      }

      const sb = await waitSupabase(5000);
      if (!sb) {
        if (status) status.textContent = "Не удалось подключиться к базе.";
        return;
      }

      for (const table of MEDAL_TABLES) {
        const res = await sb.from(table).select("*");
        if (!res.error) {
          const rows = (res.data || []).slice().sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || (a.id ?? 0) - (b.id ?? 0));
          drawMedals(rows);
          if (status) status.textContent = rows.length ? `Медалей в каталоге: ${rows.length}` : "Медали пока не добавлены.";
          return;
        }
      }

      if (status) status.textContent = "Таблица медалей в Supabase не найдена или недоступна.";
    }

    document.addEventListener("DOMContentLoaded", async () => {
      if (typeof initPortalPage === "function") {
        try { await initPortalPage("medals"); } catch (e) { console.error(e); }
      }
      await renderMedals();
      if (typeof window.initMedalsEditor === "function") {
        await window.initMedalsEditor();
      }
      document.addEventListener("portal:medals-updated", (e) => {
        if (Array.isArray(e.detail)) renderMedals(e.detail);
        else renderMedals();
      });
    });
  </script>
</body>
</html>
