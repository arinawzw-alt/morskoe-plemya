(function () {
  const SHOP_TABLE = "shop_items";
  const SETTINGS_TABLE = "shop_settings";
  const SEASON_KEY = "morskoe_shop_active_season_v1";
  const STAFF_ROLES = new Set(["создатель"]);
  const CAT_BASE = encodeURI("./assets/альб.png");
  const PRESET_COSTUME = encodeURI("./assets/сундук костюм.png");
  const PRESET_BOARD = encodeURI("./assets/доскамагаз.png");

  let itemsCache = [];
  let editingId = null;

  function canEditShop() {
    const role = String(window.portal?.role || window.portal?.profile?.role || "").trim().toLowerCase();
    const rolesSet = window.STAFF_ROLES instanceof Set ? window.STAFF_ROLES : STAFF_ROLES;
    const isStaff = typeof window.isStaffRole === "function"
      ? window.isStaffRole(role)
      : rolesSet.has(role);
    return isStaff && typeof window.isEditMode === "function" && window.isEditMode();
  }

  function esc(v) {
    return typeof window.escapeHtml === "function"
      ? window.escapeHtml(v)
      : String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function getSection(item) {
    const raw = String(item?.section || item?.kind || item?.type || "costumes").toLowerCase();
    return raw.includes("board") || raw.includes("дощ") || raw.includes("доск") ? "boards" : "costumes";
  }

  function normalizeSeason(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (s === "spring" || s === "весна") return "spring";
    if (s === "summer" || s === "лето") return "summer";
    return "winter";
  }

  function ensurePanel() {
    let panel = document.getElementById("shop-editor-panel");
    if (panel) return panel;

    const main = document.querySelector("main");
    if (!main) return null;

    panel = document.createElement("section");
    panel.id = "shop-editor-panel";
    panel.className = "drawer";
    panel.style.marginTop = "20px";
    panel.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">
        <h3 style="margin:0;">Редактор магазина</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-mini" id="shop-new-item-btn">+ Новая позиция</button>
          <button type="button" class="btn btn-ghost btn-mini" id="shop-reload-btn">Обновить из БД</button>
        </div>
      </div>
      <p class="muted" id="shop-editor-status" style="margin:8px 0 12px;">Выберите позицию для правки или добавьте новую.</p>
      <form id="shop-editor-form" class="form-grid" style="display:none;margin-bottom:16px;padding:14px;border:1px solid var(--border);border-radius:14px;background:#fffafd;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <label>Название<input type="text" id="se-title" required /></label>
          <label>Раздел
            <select id="se-section">
              <option value="costumes">Костюмы</option>
              <option value="boards">Дощечки</option>
            </select>
          </label>
          <label>Сезон
            <select id="se-season">
              <option value="winter">Зима</option>
              <option value="spring">Весна</option>
              <option value="summer">Лето</option>
            </select>
          </label>
          <label>Порядок<input type="number" id="se-sort" value="1" /></label>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <label>ID / описание<input type="text" id="se-desc" placeholder="ID 8163" /></label>
          <label>Базовая цена (если нет вариантов)<input type="number" id="se-price" min="0" value="10" /></label>
          <label>Картинка (путь или URL)<input type="text" id="se-img" placeholder="${PRESET_COSTUME}" /></label>
          <label style="display:flex;gap:8px;align-items:center;align-self:end;padding-bottom:8px;">
            <input type="checkbox" id="se-active" checked style="width:auto;" />
            <span>Активна в каталоге</span>
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-ghost btn-mini" id="se-preset-costume">Пресет: сундучок</button>
          <button type="button" class="btn btn-ghost btn-mini" id="se-preset-board">Пресет: дощечка</button>
          <button type="button" class="btn btn-ghost btn-mini" id="se-preset-cat">Пресет: обложка</button>
        </div>
        <label>Варианты срока и цены (JSON-массив, опционально)
          <textarea id="se-options" rows="2" placeholder='[{"label":"1 неделя","price":10},{"label":"2 недели","price":15}]'></textarea>
        </label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" class="btn">Сохранить</button>
          <button type="button" class="btn btn-ghost" id="se-cancel-btn">Отмена</button>
          <button type="button" class="btn btn-ghost" id="se-delete-btn" style="display:none;color:#a8384b;">Удалить</button>
        </div>
      </form>
      <div id="shop-editor-list" style="display:grid;gap:8px;"></div>
    `;

    main.appendChild(panel);

    document.getElementById("shop-new-item-btn")?.addEventListener("click", () => openForm(null));
    document.getElementById("shop-reload-btn")?.addEventListener("click", reloadItems);
    document.getElementById("se-cancel-btn")?.addEventListener("click", closeForm);
    document.getElementById("se-delete-btn")?.addEventListener("click", deleteCurrent);
    document.getElementById("shop-editor-form")?.addEventListener("submit", saveForm);

    document.getElementById("se-preset-costume")?.addEventListener("click", () => {
      document.getElementById("se-img").value = PRESET_COSTUME;
    });
    document.getElementById("se-preset-board")?.addEventListener("click", () => {
      document.getElementById("se-img").value = PRESET_BOARD;
    });
    document.getElementById("se-preset-cat")?.addEventListener("click", () => {
      document.getElementById("se-img").value = CAT_BASE;
    });

    return panel;
  }

  function closeForm() {
    editingId = null;
    const form = document.getElementById("shop-editor-form");
    if (form) form.style.display = "none";
  }

  function openForm(item) {
    const form = document.getElementById("shop-editor-form");
    if (!form) return;
    editingId = item?.id ?? null;

    document.getElementById("se-title").value = item?.title || item?.name || "";
    document.getElementById("se-section").value = getSection(item || {});
    document.getElementById("se-season").value = normalizeSeason(item?.season || item?.category || "winter");
    document.getElementById("se-sort").value = String(item?.sort_order ?? (itemsCache.length + 1));
    document.getElementById("se-desc").value = item?.code_or_desc || item?.description || "";
    document.getElementById("se-price").value = String(item?.price ?? item?.cost ?? 10);
    document.getElementById("se-img").value = item?.image_url || item?.image_path || item?.image || "";
    document.getElementById("se-active").checked = item?.is_active !== false;
    document.getElementById("se-options").value = Array.isArray(item?.options) && item.options.length
      ? JSON.stringify(item.options)
      : "";

    const delBtn = document.getElementById("se-delete-btn");
    if (delBtn) delBtn.style.display = editingId ? "" : "none";

    form.style.display = "grid";
    document.getElementById("se-title")?.focus();
  }

  function buildPayload() {
    const rawOpts = document.getElementById("se-options").value.trim();
    let options = null;
    if (rawOpts) {
      const parsed = JSON.parse(rawOpts);
      if (!Array.isArray(parsed)) throw new Error("Варианты должны быть JSON-массивом.");
      options = parsed;
    }

    const imgVal = document.getElementById("se-img").value.trim();
    return {
      title: document.getElementById("se-title").value.trim(),
      section: document.getElementById("se-section").value,
      season: normalizeSeason(document.getElementById("se-season").value),
      code_or_desc: document.getElementById("se-desc").value.trim() || null,
      price: Number(document.getElementById("se-price").value || 0),
      options,
      is_active: Boolean(document.getElementById("se-active").checked),
      image_url: imgVal ? encodeURI(decodeURI(imgVal)) : null,
      sort_order: Number(document.getElementById("se-sort").value || 0),
      updated_at: new Date().toISOString()
    };
  }

  async function saveForm(e) {
    e.preventDefault();
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("shop-editor-status");
    if (!sb) return;

    let payload;
    try {
      payload = buildPayload();
    } catch (err) {
      if (statusEl) statusEl.textContent = `Ошибка в полях: ${err.message}`;
      return;
    }

    if (!payload.title) {
      if (statusEl) statusEl.textContent = "Укажите название позиции.";
      return;
    }

    const res = editingId
      ? await sb.from(SHOP_TABLE).update(payload).eq("id", editingId)
      : await sb.from(SHOP_TABLE).insert(payload);

    if (res.error) {
      if (statusEl) statusEl.textContent = `Ошибка сохранения: ${res.error.message}`;
      return;
    }

    closeForm();
    if (statusEl) statusEl.textContent = "Сохранено.";
    await reloadItems();
  }

  async function deleteCurrent() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("shop-editor-status");
    if (!sb || !editingId) return;

    const { error } = await sb.from(SHOP_TABLE).delete().eq("id", editingId);
    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
      return;
    }

    closeForm();
    if (statusEl) statusEl.textContent = "Позиция удалена.";
    await reloadItems();
  }

  function renderEditorList() {
    const list = document.getElementById("shop-editor-list");
    if (!list) return;

    if (!itemsCache.length) {
      list.innerHTML = `<div class="muted">В таблице ${SHOP_TABLE} пока нет записей.</div>`;
      return;
    }

    list.innerHTML = itemsCache.map((item) => `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;padding:8px 12px;border:1px solid var(--border);border-radius:12px;background:#fff;">
        <div>
          <strong>${esc(item.title || item.name || "Без названия")}</strong>
          <span class="muted"> · ${esc(getSection(item))} · ${esc(normalizeSeason(item.season || item.category))} · ${item.is_active === false ? "скрыта" : "активна"}</span>
        </div>
        <button type="button" class="btn btn-ghost btn-mini" data-se-edit="${esc(item.id)}">Править</button>
      </div>
    `).join("");

    list.querySelectorAll("[data-se-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = itemsCache.find((x) => String(x.id) === String(btn.dataset.seEdit));
        if (found) openForm(found);
      });
    });
  }

  async function reloadItems() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("shop-editor-status");
    if (!sb) return;

    const { data, error } = await sb
      .from(SHOP_TABLE)
      .select("*")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка загрузки: ${error.message}`;
      return;
    }

    itemsCache = data || [];
    renderEditorList();
    document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: itemsCache }));
  }

  function syncShopEditorButtons() {
    const allowed = canEditShop();
    document.querySelectorAll("[data-edit-shop-id]").forEach((btn) => {
      btn.style.display = allowed ? "" : "none";
      if (allowed && !btn.dataset.boundEdit) {
        btn.dataset.boundEdit = "1";
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const found = itemsCache.find((x) => String(x.id) === String(btn.dataset.editShopId));
          const panel = ensurePanel();
          if (panel) panel.classList.add("open");
          openForm(found || null);
          panel?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
    });
  }

  async function initShopEditor(initialItems) {
    if (Array.isArray(initialItems) && initialItems.length) {
      itemsCache = initialItems;
    }
    const panel = ensurePanel();
    const allowed = canEditShop();
    if (panel) {
      panel.classList.toggle("open", allowed);
      panel.style.display = allowed ? "" : "none";
    }
    syncShopEditorButtons();
    if (allowed) {
      renderEditorList();
      if (!itemsCache.length) await reloadItems();
    }
  }

  window.initShopEditor = initShopEditor;
  window.syncShopEditorButtons = syncShopEditorButtons;

  document.addEventListener("portal:edit-mode-change", () => {
    initShopEditor(itemsCache);
  });

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => initShopEditor(itemsCache), 150);
  });
})();
