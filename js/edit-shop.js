(function () {
  let isSaving = false;
  let isSyncing = false;
  let itemsCache = [];

  function canEditShop() {
    const role = String(window.portal?.role || window.portal?.profile?.role || "").trim().toLowerCase();
    const isStaff = typeof window.isStaffRole === "function"
      ? window.isStaffRole(role)
      : (window.STAFF_ROLES instanceof Set ? window.STAFF_ROLES.has(role) : role === "создатель");
    return isStaff && typeof window.isEditMode === "function" && window.isEditMode();
  }

  async function waitForSupabase(timeoutMs = 4000) {
    if (window.portal?.supabase) return window.portal.supabase;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (window.portal?.supabase) return window.portal.supabase;
      await new Promise((r) => setTimeout(r, 100));
    }
    return window.portal?.supabase || null;
  }

  function setShopStatus(message, mode = "info") {
    const el = document.getElementById("shop-editor-status");
    if (!el) return;
    el.textContent = message;
    el.dataset.statusMode = mode;
  }

  function ensureShopPanel() {
    let panel = document.getElementById("shop-editor-panel");
    if (panel) return panel;

    const main = document.querySelector("main");
    if (!main) return null;

    panel = document.createElement("section");
    panel.id = "shop-editor-panel";
    panel.className = "card staff-only";
    panel.style.marginTop = "16px";
    panel.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">
        <h3 style="margin:0;">Редактор магазина</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="subtab-btn" id="shop-reload-btn">Обновить из базы</button>
          <button type="button" class="btn" id="shop-save-btn">Сохранить в базу</button>
        </div>
      </div>
      <p class="muted" id="shop-editor-status" style="margin:8px 0 12px;">Ожидание синхронизации...</p>
      <div id="shop-editor-list"></div>
    `;

    main.appendChild(panel);
    document.getElementById("shop-reload-btn")?.addEventListener("click", syncShopEditor);
    document.getElementById("shop-save-btn")?.addEventListener("click", saveShopChanges);
    return panel;
  }

  async function fetchShopItems() {
    const sb = await waitForSupabase(3000);
    if (!sb) {
      setShopStatus("Локальный режим: нет подключения к Supabase.", "local");
      return [];
    }

    const { data, error } = await sb
      .from("shop_items")
      .select("id,code,title,description,price,is_active,sort_order,updated_at")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      setShopStatus(`Ошибка загрузки из базы: ${error.message}`, "error");
      return [];
    }
    return Array.isArray(data) ? data : [];
  }

  function renderShopList(items) {
    const wrap = document.getElementById("shop-editor-list");
    if (!wrap) return;

    itemsCache = items;
    if (!items.length) {
      wrap.innerHTML = `<p class="muted">Товары не найдены или таблица shop_items пуста.</p>`;
      return;
    }

    const esc = typeof window.escapeHtml === "function"
      ? window.escapeHtml
      : (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    wrap.innerHTML = items.map((item) => `
      <div class="shop-editor-row" data-id="${esc(item.id)}" style="display:grid;grid-template-columns:120px 1fr 110px auto;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
        <input type="text" class="shop-code" value="${esc(item.code || "")}" placeholder="код" />
        <input type="text" class="shop-title" value="${esc(item.title || "")}" placeholder="название" />
        <input type="number" class="shop-price" value="${Number(item.price ?? 0)}" min="0" step="1" />
        <label style="display:inline-flex;gap:6px;align-items:center;white-space:nowrap;cursor:pointer;">
          <input type="checkbox" class="shop-active" ${item.is_active !== false ? "checked" : ""} />
          <span>Активен</span>
        </label>
      </div>
    `).join("");
  }

  async function saveShopChanges() {
    if (isSaving) return;
    const sb = await waitForSupabase(2000);
    const saveBtn = document.getElementById("shop-save-btn");

    if (!sb) {
      setShopStatus("Сохранение в базу недоступно: клиент Supabase не инициализирован.", "local");
      return;
    }

    const rows = [...document.querySelectorAll("#shop-editor-list .shop-editor-row")];
    if (!rows.length) {
      setShopStatus("Нет строк для сохранения.", "info");
      return;
    }

    const payload = rows.map((row) => {
      const id = row.dataset.id;
      const code = row.querySelector(".shop-code")?.value.trim() || "";
      const title = row.querySelector(".shop-title")?.value.trim() || "";
      const price = Math.max(0, Number(row.querySelector(".shop-price")?.value || 0));
      const is_active = Boolean(row.querySelector(".shop-active")?.checked);
      return { id, code, title, price, is_active, updated_at: new Date().toISOString() };
    });

    isSaving = true;
    if (saveBtn) saveBtn.disabled = true;
    setShopStatus(`Сохраняем товары в базу (${payload.length})...`, "info");

    const { error } = await sb
      .from("shop_items")
      .upsert(payload, { onConflict: "id" });

    isSaving = false;
    if (saveBtn) saveBtn.disabled = false;

    if (error) {
      setShopStatus(`Ошибка сохранения в базу: ${error.message}`, "error");
      return;
    }

    setShopStatus(`Сохранено в базу: ${payload.length} поз.`, "server");
    document.dispatchEvent(new CustomEvent("portal:shop-updated"));
  }

  async function syncShopEditor() {
    if (isSyncing) return;
    const panel = document.getElementById("shop-editor-panel");
    if (!canEditShop()) {
      if (panel) panel.style.display = "none";
      return;
    }

    isSyncing = true;
    try {
      const activePanel = ensureShopPanel();
      if (!activePanel) return;
      activePanel.style.display = "";
      setShopStatus("Загружаем товары из базы...", "info");
      const items = await fetchShopItems();
      renderShopList(items);
      if (items.length) {
        setShopStatus(`Загружено с сервера: ${items.length} поз.`, "server");
      }
    } finally {
      isSyncing = false;
    }
  }

  window.initShopEditor = syncShopEditor;

  document.addEventListener("portal:edit-mode-change", syncShopEditor);
  document.addEventListener("DOMContentLoaded", () => {
    syncShopEditor();
  });
})();
