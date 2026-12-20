(function () {
  const MEDALS_TABLE = "medals";
  const STAFF_SET =
    window.STAFF_ROLES instanceof Set
      ? window.STAFF_ROLES
      : new Set([
          "admin",
          "создатель",
          "хранитель моря",
          "командир",
          "глава",
          "ответственный",
          "модератор"
        ]);

  let currentMedals = [];
  let editingId = null;

  function canEditMedals() {
    const role = String(
      window.portal?.role || window.portal?.profile?.role || ""
    )
      .trim()
      .toLowerCase();
    const editOn =
      typeof window.isEditMode === "function"
        ? window.isEditMode()
        : Boolean(window.portal?.editMode);
    return STAFF_SET.has(role) && editOn;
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

  async function loadMedalsData() {
    const sb = window.portal?.supabase;
    if (!sb || !canEditMedals()) return [];

    const { data, error } = await sb
      .from(MEDALS_TABLE)
      .select("*")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      const fallback = await sb.from(MEDALS_TABLE).select("*");
      currentMedals = fallback.data || [];
      return currentMedals;
    }
    currentMedals = data || [];
    return currentMedals;
  }

  function renderEditorPanel() {
    const host = document.getElementById("medal-editor-panel");
    if (!host) return;

    if (!canEditMedals()) {
      host.innerHTML = "";
      host.style.display = "none";
      return;
    }

    host.style.display = "block";
    const item =
      editingId != null
        ? currentMedals.find((m) => String(m.id) === String(editingId)) || null
        : null;

    const titleVal = item?.title || item?.name || "";
    const descVal = item?.description || item?.rule || item?.rules || "";
    const iconVal = item?.icon_url || item?.image_url || item?.icon || "";
    const tier1Val = item?.tier1_req ?? item?.bronze_req ?? item?.req_1 ?? "";
    const tier2Val = item?.tier2_req ?? item?.silver_req ?? item?.req_2 ?? "";
    const tier3Val = item?.tier3_req ?? item?.gold_req ?? item?.req_3 ?? "";
    const orderVal = item?.sort_order ?? currentMedals.length + 1;

    host.innerHTML = `
      <div class="card" style="margin-top:14px;border:1px solid #c95789;background:rgba(255,248,252,0.92);">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px;">
          <h3 style="margin:0;">${item ? `Редактирование медали #${esc(item.id)}` : "Новая медаль"}</h3>
          <span class="muted" style="font-size:0.82rem;">Таблица: ${esc(MEDALS_TABLE)}</span>
        </div>

        <form id="medal-editor-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            Название
            <input type="text" id="m-title" value="${esc(titleVal)}" required placeholder="Например, Хранитель глубин" />
          </label>
          <label style="display:flex;flex-direction:gap:4px;font-size:0.84rem;">
            Порядок
            <input type="number" id="m-order" value="${esc(orderVal)}" min="0" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;grid-column:1 / -1;">
            Ссылка на иконку / картинку
            <input type="text" id="m-icon" value="${esc(iconVal)}" placeholder="https://... или ./assets/medals/..." />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            Порог 1-й степени
            <input type="text" id="m-tier1" value="${esc(tier1Val)}" placeholder="например, 10 отписей" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            Порог 2-й степени
            <input type="text" id="m-tier2" value="${esc(tier2Val)}" placeholder="например, 30 отписей" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;">
            Порог 3-й степени
            <input type="text" id="m-tier3" value="${esc(tier3Val)}" placeholder="например, 70 отписей" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:0.84rem;grid-column:1 / -1;">
            Описание и правила выдачи
            <textarea id="m-desc" rows="3" placeholder="За что выдаётся медаль и какие требования нужно выполнить...">${esc(descVal)}</textarea>
          </label>

          <div style="display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;align-items:center;">
            <button type="submit" class="btn">${item ? "Сохранить изменения" : "Добавить медаль"}</button>
            ${item ? `<button type="button" class="subtab-btn" id="m-cancel-edit">Отменить выбор</button>` : ""}
            ${item ? `<button type="button" class="subtab-btn" id="m-delete-btn" style="border-color:#c95789;color:#9b2257;">Удалить медаль</button>` : ""}
            <span class="muted" id="m-editor-status" style="font-size:0.84rem;"></span>
          </div>
        </form>
      </div>
    `;

    const form = document.getElementById("medal-editor-form");
    const statusEl = document.getElementById("m-editor-status");

    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sb = window.portal?.supabase;
      if (!sb || !canEditMedals()) return;

      const title = document.getElementById("m-title").value.trim();
      const sortOrder = Number(document.getElementById("m-order").value || 0);
      const iconUrl = document.getElementById("m-icon").value.trim();
      const tier1 = document.getElementById("m-tier1").value.trim();
      const tier2 = document.getElementById("m-tier2").value.trim();
      const tier3 = document.getElementById("m-tier3").value.trim();
      const desc = document.getElementById("m-desc").value.trim();

      const sample = currentMedals[0] || {};
      const payload = {};

      if ("title" in sample || !("name" in sample)) payload.title = title;
      if ("name" in sample) payload.name = title;
      if ("sort_order" in sample || item) payload.sort_order = sortOrder;
      if ("description" in sample || !("rule" in sample)) payload.description = desc;
      if ("rule" in sample) payload.rule = desc;
      if ("icon_url" in sample || !("image_url" in sample)) payload.icon_url = iconUrl || null;
      if ("image_url" in sample) payload.image_url = iconUrl || null;
      if ("tier1_req" in sample || !("bronze_req" in sample)) payload.tier1_req = tier1 || null;
      if ("tier2_req" in sample || !("silver_req" in sample)) payload.tier2_req = tier2 || null;
      if ("tier3_req" in sample || !("gold_req" in sample)) payload.tier3_req = tier3 || null;

      if (statusEl) statusEl.textContent = "Сохранение...";

      const res = item
        ? await sb.from(MEDALS_TABLE).update(payload).eq("id", item.id)
        : await sb.from(MEDALS_TABLE).insert(payload);

      if (res.error) {
        if (statusEl) statusEl.textContent = `Ошибка: ${res.error.message}`;
        return;
      }

      editingId = null;
      await loadMedalsData();
      document.dispatchEvent(new CustomEvent("portal:medals-updated", { detail: currentMedals }));
      renderEditorPanel();
    });

    document.getElementById("m-cancel-edit")?.addEventListener("click", () => {
      editingId = null;
      renderEditorPanel();
    });

    document.getElementById("m-delete-btn")?.addEventListener("click", async () => {
      if (!item || !canEditMedals()) return;
      const sb = window.portal?.supabase;
      if (!sb) return;
      const { error } = await sb.from(MEDALS_TABLE).delete().eq("id", item.id);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
        return;
      }
      editingId = null;
      await loadMedalsData();
      document.dispatchEvent(new CustomEvent("portal:medals-updated", { detail: currentMedals }));
      renderEditorPanel();
    });
  }

  function decorateMedalCardsWithEditButtons() {
    const canEdit = canEditMedals();
    document.querySelectorAll("[data-medal-edit-id]").forEach((btn) => {
      btn.style.display = canEdit ? "inline-flex" : "none";
      btn.onclick = () => {
        editingId = btn.getAttribute("data-medal-edit-id");
        renderEditorPanel();
        document
          .getElementById("medal-editor-panel")
          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
    });
  }

  window.initMedalsEditor = async function initMedalsEditor() {
    if (canEditMedals()) {
      await loadMedalsData();
    }
    renderEditorPanel();
    decorateMedalCardsWithEditButtons();
  };

  document.addEventListener("portal:edit-mode-change", async () => {
    if (!canEditMedals()) {
      editingId = null;
    } else if (!currentMedals.length) {
      await loadMedalsData();
    }
    renderEditorPanel();
    decorateMedalCardsWithEditButtons();
  });

  document.addEventListener("portal:medals-updated", () => {
    decorateMedalCardsWithEditButtons();
  });
})();
