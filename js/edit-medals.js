(function () {
  const MEDALS_TABLE = "medals";
  const STAFF_ROLES = new Set([
    "admin",
    "administrator",
    "moderator",
    "owner",
    "staff",
    "создатель",
    "хранитель моря",
    "командир",
    "глава",
    "ответственный",
    "модератор",
    "админ",
    "администратор"
  ]);

  let currentMedals = [];
  let editingId = null;
  let boundDelegation = false;

  function isEditModeActive() {
    if (typeof window.isEditMode === "function") {
      try {
        if (window.isEditMode()) return true;
      } catch (_) {}
    }
    if (window.portal?.editMode) return true;
    const toggle = document.querySelector(
      "[data-edit-toggle], #edit-mode-btn, #toggle-edit-btn, .edit-mode-toggle"
    );
    if (toggle) {
      const stateText = `${toggle.textContent || ""} ${toggle.getAttribute("aria-pressed") || ""}`;
      if (/вкл|on|true|active/i.test(stateText)) return true;
    }
    return false;
  }

  function getUserRole() {
    const p = window.portal || {};
    return String(
      p.role ||
      p.profile?.role ||
      p.profile?.rank_role ||
      p.user?.user_metadata?.role ||
      ""
    )
      .trim()
      .toLowerCase();
  }

  function canEditMedals() {
    if (!isEditModeActive()) return false;
    const role = getUserRole();
    if (!role) return Boolean(window.portal?.supabase);
    return STAFF_ROLES.has(role) || role.includes("модерат") || role.includes("админ");
  }

  function esc(v) {
    if (typeof escapeHtml === "function") return escapeHtml(v);
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function ensurePanelHost() {
    let host = document.getElementById("medal-editor-panel");
    if (host) return host;

    const main = document.querySelector("main") || document.body;
    host = document.createElement("div");
    host.id = "medal-editor-panel";
    host.style.display = "none";
    const footer = main.querySelector("footer");
    if (footer) main.insertBefore(host, footer);
    else main.appendChild(host);
    return host;
  }

  async function fetchMedalsFromDb() {
    const sb = window.portal?.supabase;
    if (!sb) return currentMedals;

    let res = await sb
      .from(MEDALS_TABLE)
      .select("*")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    if (res.error) {
      res = await sb.from(MEDALS_TABLE).select("*");
    }

    if (!res.error && Array.isArray(res.data)) {
      currentMedals = res.data;
    }
    return currentMedals;
  }

  function findMedalById(id) {
    if (id == null) return null;
    return currentMedals.find((m) => String(m.id) === String(id)) || null;
  }

  function buildPayload(sample, values, isUpdate) {
    const payload = {};
    const has = (k) => Object.prototype.hasOwnProperty.call(sample, k);

    if (has("title") || !has("name")) payload.title = values.title;
    if (has("name")) payload.name = values.title;

    if (has("description") || !has("rule")) payload.description = values.desc;
    if (has("rule")) payload.rule = values.desc;

    if (has("icon_url") || !has("image_url")) payload.icon_url = values.icon || null;
    if (has("image_url")) payload.image_url = values.icon || null;

    if (has("tier1_req") || isUpdate) payload.tier1_req = values.tier1 || null;
    if (has("tier2_req") || isUpdate) payload.tier2_req = values.tier2 || null;
    if (has("tier3_req") || isUpdate) payload.tier3_req = values.tier3 || null;

    if (has("sort_order") || isUpdate) payload.sort_order = values.order;
    return payload;
  }

  function renderPanel() {
    const host = ensurePanelHost();

    if (!canEditMedals()) {
      host.innerHTML = "";
      host.style.display = "none";
      return;
    }

    host.style.display = "block";
    const item = findMedalById(editingId);

    const titleVal = item?.title || item?.name || "";
    const descVal = item?.description || item?.rule || item?.rules || "";
    const iconVal = item?.icon_url || item?.image_url || item?.icon || "";
    const tier1Val = item?.tier1_req ?? item?.bronze_req ?? item?.req_1 ?? "";
    const tier2Val = item?.tier2_req ?? item?.silver_req ?? item?.req_2 ?? "";
    const tier3Val = item?.tier3_req ?? item?.gold_req ?? item?.req_3 ?? "";
    const orderVal = item?.sort_order ?? currentMedals.length + 1;

    host.innerHTML = `
      <div class="card" style="margin-top:14px;border:1px solid #c95789;background:rgba(255,248,252,0.95);">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px;">
          <h3 style="margin:0;">${item ? `Редактор медали #${esc(item.id)}` : "Новая медаль"}</h3>
          <span class="muted" style="font-size:0.82rem;">Редактор каталога · ${esc(MEDALS_TABLE)}</span>
        </div>

        <form id="medal-editor-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            Название
            <input type="text" id="m-title" value="${esc(titleVal)}" required />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            Порядок
            <input type="number" id="m-order" value="${esc(orderVal)}" min="0" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;grid-column:1 / -1;">
            Ссылка на иконку
            <input type="text" id="m-icon" value="${esc(iconVal)}" placeholder="https://... или путь к картинке" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            1 степень
            <input type="text" id="m-tier1" value="${esc(tier1Val)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            2 степень
            <input type="text" id="m-tier2" value="${esc(tier2Val)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            3 степень
            <input type="text" id="m-tier3" value="${esc(tier3Val)}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;grid-column:1 / -1;">
            Описание / правила
            <textarea id="m-desc" rows="3">${esc(descVal)}</textarea>
          </label>
          <div style="display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;align-items:center;">
            <button type="submit" class="btn">${item ? "Сохранить" : "Создать"}</button>
            ${item ? `<button type="button" class="subtab-btn" id="m-cancel">Сбросить выбор</button>` : ""}
            ${item ? `<button type="button" class="subtab-btn" id="m-delete" style="border-color:#c95789;color:#9b2257;">Удалить</button>` : ""}
            <span class="muted" id="m-status" style="font-size:0.84rem;"></span>
          </div>
        </form>
      </div>
    `;

    const statusEl = document.getElementById("m-status");

    document.getElementById("medal-editor-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sb = window.portal?.supabase;
      if (!sb || !canEditMedals()) return;

      const values = {
        title: document.getElementById("m-title").value.trim(),
        order: Number(document.getElementById("m-order").value || 0),
        icon: document.getElementById("m-icon").value.trim(),
        tier1: document.getElementById("m-tier1").value.trim(),
        tier2: document.getElementById("m-tier2").value.trim(),
        tier3: document.getElementById("m-tier3").value.trim(),
        desc: document.getElementById("m-desc").value.trim()
      };

      const payload = buildPayload(currentMedals[0] || {}, values, Boolean(item));
      if (statusEl) statusEl.textContent = "Сохранение...";

      const res = item
        ? await sb.from(MEDALS_TABLE).update(payload).eq("id", item.id).select().single()
        : await sb.from(MEDALS_TABLE).insert(payload).select().single();

      if (res.error) {
        if (statusEl) statusEl.textContent = `Ошибка: ${res.error.message}`;
        return;
      }

      editingId = null;
      await fetchMedalsFromDb();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated", { detail: currentMedals }));
    });

    document.getElementById("m-cancel")?.addEventListener("click", () => {
      editingId = null;
      renderPanel();
    });

    document.getElementById("m-delete")?.addEventListener("click", async () => {
      if (!item || !canEditMedals()) return;
      const sb = window.portal?.supabase;
      if (!sb) return;

      const { error } = await sb.from(MEDALS_TABLE).delete().eq("id", item.id);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
        return;
      }

      editingId = null;
      await fetchMedalsFromDb();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated", { detail: currentMedals }));
    });
  }

  function syncButtons() {
    const canEdit = canEditMedals();
    document.querySelectorAll("[data-medal-edit-id]").forEach((btn) => {
      btn.style.display = canEdit ? "inline-flex" : "none";
    });
  }

  function bindDelegationOnce() {
    if (boundDelegation) return;
    boundDelegation = true;

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-medal-edit-id]");
      if (!btn || !canEditMedals()) return;
      editingId = btn.getAttribute("data-medal-edit-id");
      renderPanel();
      document.getElementById("medal-editor-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  async function syncAll() {
    bindDelegationOnce();
    if (canEditMedals() && !currentMedals.length) {
      await fetchMedalsFromDb();
    }
    renderPanel();
    syncButtons();
  }

  window.syncMedalsEditorButtons = syncButtons;
  window.initMedalsEditor = async function initMedalsEditor(rows) {
    if (Array.isArray(rows)) currentMedals = rows;
    await syncAll();
  };

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(syncAll, 500);
  });

  document.addEventListener("portal:edit-mode-change", async () => {
    if (!canEditMedals()) editingId = null;
    await syncAll();
  });

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-edit-toggle], #edit-mode-btn, #toggle-edit-btn, .edit-mode-toggle")) {
      setTimeout(syncAll, 60);
    }
  });
})();
