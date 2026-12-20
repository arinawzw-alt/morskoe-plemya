(function () {
  const SHOP_TABLE = "shop_items";
  const BUCKET_CANDIDATES = ["shop", "shop-items", "images", "medals", "public", "avatars"];
  const ARCHIVE_KEY = "morskoe_shop_archived_ids_v1";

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

  let items = [];
  let editingId = null;
  let forceCreate = false;
  let uploadedUrl = "";
  let lastStateKey = "";
  let bound = false;

  function esc(v) {
    if (typeof escapeHtml === "function") return escapeHtml(v);
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadArchivedIds() {
    try {
      const arr = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || "[]");
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveArchivedIds(set) {
    try {
      localStorage.setItem(ARCHIVE_KEY, JSON.stringify([...set]));
    } catch (_) {}
  }

  function isEditModeActive() {
    if (typeof window.isEditMode === "function") {
      try {
        if (window.isEditMode()) return true;
      } catch (_) {}
    }
    if (window.portal?.editMode || window.portal?.edit_mode) return true;

    const header = document.getElementById("site-header");
    if (header) {
      for (const el of header.querySelectorAll("button, a, [role='button'], input[type='checkbox']")) {
        if (el.type === "checkbox" && el.checked && /edit|редакт/i.test(el.id + el.name)) return true;
        const txt = `${el.textContent || ""} ${el.getAttribute("aria-pressed") || ""} ${el.dataset.state || ""}`;
        if (/редактор/i.test(txt) && /(вкл|on|true|active)/i.test(txt)) return true;
      }
    }
    return false;
  }

  function getUserRole() {
    const p = window.portal || {};
    return String(
      p.role ||
      p.profile?.role ||
      p.profile?.rank_role ||
      p.profile?.staff_role ||
      p.user?.user_metadata?.role ||
      ""
    )
      .trim()
      .toLowerCase();
  }

  function canEditShop() {
    if (!isEditModeActive()) return false;
    const role = getUserRole();
    if (!role) return Boolean(window.portal?.supabase);
    return STAFF_ROLES.has(role) || role.includes("модерат") || role.includes("админ");
  }

  function ensureHost() {
    let host = document.getElementById("shop-editor-panel");
    if (host) return host;
    const main = document.querySelector("main") || document.body;
    host = document.createElement("section");
    host.id = "shop-editor-panel";
    host.style.display = "none";
    main.appendChild(host);
    return host;
  }

  function isItemArchived(item) {
    if (!item) return false;
    if (item.is_archived === true || item.archived === true || item.is_active === false) return true;
    return loadArchivedIds().has(String(item.id));
  }

  async function refreshShopData() {
    const sb = window.portal?.supabase;
    if (!sb) return;
    let res = await sb
      .from(SHOP_TABLE)
      .select("*")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });
    if (res.error) res = await sb.from(SHOP_TABLE).select("*");
    if (!res.error && Array.isArray(res.data)) items = res.data;
  }

  async function uploadShopImage(file, prefix) {
    const sb = window.portal?.supabase;
    if (!sb || !file) return { error: new Error("Нет клиента Supabase или файла.") };
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const safePrefix = String(prefix || "item").replace(/[^a-zA-Z0-9_-]/g, "") || "item";
    const filePath = `${safePrefix}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    let lastErr = null;
    for (const bucket of BUCKET_CANDIDATES) {
      const { error } = await sb.storage.from(bucket).upload(filePath, file, { cacheControl: "3600", upsert: true });
      if (!error) {
        const { data } = sb.storage.from(bucket).getPublicUrl(filePath);
        return { url: data?.publicUrl || "", bucket };
      }
      lastErr = error;
    }
    return { error: lastErr || new Error("Не удалось загрузить картинку в Storage.") };
  }

  function buildPayload(sample, values, isUpdate) {
    const payload = {};
    const has = (k) => Object.prototype.hasOwnProperty.call(sample, k);

    if (has("title") || !has("name")) payload.title = values.title;
    if (has("name")) payload.name = values.title;

    if (has("price") || !has("cost")) payload.price = values.price;
    if (has("cost")) payload.cost = values.price;

    if (has("kind")) payload.kind = values.kind;
    if (has("season") || (!has("category") && !has("group_key"))) payload.season = values.season || null;
    if (has("category")) payload.category = values.season || null;

    if (has("description")) payload.description = values.description || null;

    if (has("image_url") || !has("image_path")) payload.image_url = values.image || null;
    if (has("image_path")) payload.image_path = values.image || null;

    if (has("stock") && isUpdate) payload.stock = values.stock;
    if (has("sort_order")) payload.sort_order = values.sortOrder;

    return payload;
  }

  function renderPanel() {
    const host = ensureHost();
    if (!canEditShop()) {
      host.innerHTML = "";
      host.style.display = "none";
      return;
    }

    const focusedInside = host.contains(document.activeElement);
    if (host.style.display === "block" && host.querySelector("#shop-edit-form") && focusedInside) return;

    host.style.display = "block";
    const item =
      !forceCreate && editingId != null
        ? items.find((x) => String(x.id) === String(editingId)) || null
        : null;

    const archived = isItemArchived(item);
    const kindRaw = String(item?.kind || item?.type || item?.section || "costumes").toLowerCase();
    const kindVal = kindRaw.includes("board") || kindRaw.includes("дощ") ? "boards" : "costumes";
    const titleVal = item?.title ?? item?.name ?? "";
    const priceVal = item?.price ?? item?.cost ?? 0;
    const seasonVal = String(item?.season ?? item?.category ?? item?.group_key ?? "winter").toLowerCase();
    const stockVal = item?.stock ?? "";
    const orderVal = item?.sort_order ?? items.length + 1;
    const descVal = item?.description ?? "";
    const imgVal = uploadedUrl || item?.image_url || item?.image_path || item?.image || "";

    const archivedChips = items.filter(isItemArchived);
    const archivedHtml = archivedChips.length
      ? archivedChips
          .map(
            (a) =>
              `<button type="button" class="subtab-btn btn-sm" data-pick-shop="${esc(a.id)}">#${esc(a.id)} ${esc(a.title || a.name || "")}</button>`
          )
          .join("")
      : `<span class="muted" style="font-size:0.82rem;">Архив пуст.</span>`;

    host.innerHTML = `
      <div class="card" style="margin-top:18px;border:1px solid var(--accent);background:var(--surface);">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <h3 style="margin:0;">${item ? `Редактор товара #${esc(item.id)}` : "Новый товар"}</h3>
            <button type="button" class="btn btn-sm" id="se-add-new">+ Добавить товар</button>
          </div>
          <span class="muted" style="font-size:0.82rem;">роль: ${esc(getUserRole() || "—")} · ${esc(SHOP_TABLE)}</span>
        </div>

        <form id="shop-edit-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;">
          <label>
            Название
            <input type="text" id="se-title" value="${esc(titleVal)}" required />
          </label>
          <label>
            Раздел
            <select id="se-kind">
              <option value="costumes" ${kindVal === "costumes" ? "selected" : ""}>Сундучок с костюмами</option>
              <option value="boards" ${kindVal === "boards" ? "selected" : ""}>Украсить дощечку</option>
            </select>
          </label>
          <label>
            Цена (жемчуг / баллы)
            <input type="number" step="any" id="se-price" value="${esc(priceVal)}" required />
          </label>
          <label>
            Сезон
            <select id="se-season">
              <option value="spring" ${seasonVal === "spring" ? "selected" : ""}>Весна</option>
              <option value="summer" ${seasonVal === "summer" ? "selected" : ""}>Лето</option>
              <option value="autumn" ${seasonVal === "autumn" ? "selected" : ""}>Осень</option>
              <option value="winter" ${seasonVal === "winter" ? "selected" : ""}>Зима</option>
            </select>
          </label>
          <label>
            Остаток (пусто = безлимит)
            <input type="number" min="0" id="se-stock" value="${esc(stockVal)}" />
          </label>
          <label>
            Порядок
            <input type="number" id="se-order" value="${esc(orderVal)}" />
          </label>

          <div style="grid-column:1 / -1;display:grid;gap:8px;padding:10px;border-radius:12px;background:var(--surface-soft);border:1px solid var(--border);">
            <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
              <img id="se-img-preview" src="${esc(imgVal)}" alt="" style="width:48px;height:48px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid var(--border);" onerror="this.style.opacity=0.3" />
              <div style="flex:1 1 240px;display:grid;gap:6px;">
                <label style="margin:0;">
                  Ссылка на картинку
                  <input type="text" id="se-img" value="${esc(imgVal)}" placeholder="./assets/item.png или https://..." />
                </label>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                  <input type="file" id="se-img-file" accept="image/*" style="max-width:280px;" />
                  <button type="button" class="subtab-btn btn-sm" id="se-upload-btn">Загрузить картинку</button>
                  <span class="muted" id="se-upload-status" style="font-size:0.8rem;"></span>
                </div>
              </div>
            </div>
          </div>

          <label style="grid-column:1 / -1;">
            Описание
            <textarea id="se-desc" rows="2">${esc(descVal)}</textarea>
          </label>

          <div style="display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;align-items:center;">
            <button type="submit" class="btn">${item ? "Сохранить товар" : "Создать товар"}</button>
            ${
              item
                ? archived
                  ? `<button type="button" class="subtab-btn" id="se-unarchive">Вернуть из архива</button>`
                  : `<button type="button" class="subtab-btn" id="se-archive">В архив (скрыть)</button>`
                : ""
            }
            ${
              item
                ? `<button type="button" class="subtab-btn" id="se-delete" style="border-color:var(--accent);color:var(--accent-dark);">Удалить навсегда</button>`
                : ""
            }
            ${item ? `<button type="button" class="subtab-btn" id="se-cancel">Сбросить выбор</button>` : ""}
            <span class="muted" id="se-status" style="font-size:0.84rem;"></span>
          </div>
        </form>

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span class="muted" style="font-size:0.82rem;">В архиве (${archivedChips.length}):</span>
          ${archivedHtml}
        </div>
      </div>
    `;

    const statusEl = document.getElementById("se-status");
    const imgInput = document.getElementById("se-img");
    const imgPreview = document.getElementById("se-img-preview");
    const uploadStatus = document.getElementById("se-upload-status");

    imgInput?.addEventListener("input", () => {
      if (imgPreview) {
        imgPreview.src = imgInput.value.trim();
        imgPreview.style.opacity = "1";
      }
    });

    document.getElementById("se-add-new")?.addEventListener("click", () => {
      editingId = null;
      forceCreate = true;
      uploadedUrl = "";
      renderPanel();
    });

    document.getElementById("se-upload-btn")?.addEventListener("click", async () => {
      const file = document.getElementById("se-img-file")?.files?.[0];
      if (!file) {
        if (uploadStatus) uploadStatus.textContent = "Сначала выбери файл.";
        return;
      }
      if (uploadStatus) uploadStatus.textContent = "Загрузка...";
      const res = await uploadShopImage(file, item?.id || "shop");
      if (res.error) {
        if (uploadStatus) uploadStatus.textContent = `Ошибка: ${res.error.message}`;
        return;
      }
      uploadedUrl = res.url;
      if (imgInput) imgInput.value = res.url;
      if (imgPreview) {
        imgPreview.src = res.url;
        imgPreview.style.opacity = "1";
      }
      if (uploadStatus) uploadStatus.textContent = `Загружено в ${res.bucket}`;
    });

    document.getElementById("shop-edit-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sb = window.portal?.supabase;
      if (!sb || !canEditShop()) return;

      const stockRaw = document.getElementById("se-stock").value.trim();
      const values = {
        title: document.getElementById("se-title").value.trim(),
        kind: document.getElementById("se-kind").value,
        price: Number(document.getElementById("se-price").value || 0),
        season: document.getElementById("se-season").value,
        stock: stockRaw === "" ? null : Number(stockRaw),
        sortOrder: Number(document.getElementById("se-order").value || 0),
        image: document.getElementById("se-img").value.trim(),
        description: document.getElementById("se-desc").value.trim()
      };

      const payload = buildPayload(items[0] || {}, values, Boolean(item));
      if (statusEl) statusEl.textContent = "Сохранение...";

      const res = item
        ? await sb.from(SHOP_TABLE).update(payload).eq("id", item.id).select().single()
        : await sb.from(SHOP_TABLE).insert(payload).select().single();

      if (res.error) {
        if (statusEl) statusEl.textContent = `Ошибка: ${res.error.message}`;
        return;
      }

      editingId = res.data?.id ?? item?.id ?? null;
      forceCreate = false;
      uploadedUrl = "";
      await refreshShopData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: items }));
    });

    const toggleArchive = async (toArchive) => {
      if (!item || !canEditShop()) return;
      const sb = window.portal?.supabase;
      if (!sb) return;
      const set = loadArchivedIds();
      if (toArchive) set.add(String(item.id));
      else set.delete(String(item.id));
      saveArchivedIds(set);

      const patch = {};
      if ("is_archived" in item) patch.is_archived = toArchive;
      if ("is_active" in item) patch.is_active = !toArchive;
      if (Object.keys(patch).length) {
        const { error } = await sb.from(SHOP_TABLE).update(patch).eq("id", item.id);
        if (error && statusEl) {
          statusEl.textContent = `Локально скрыто, БД: ${error.message}`;
        }
      }
      await refreshShopData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: items }));
    };

    document.getElementById("se-archive")?.addEventListener("click", () => toggleArchive(true));
    document.getElementById("se-unarchive")?.addEventListener("click", () => toggleArchive(false));

    document.getElementById("se-delete")?.addEventListener("click", async () => {
      if (!item || !canEditShop()) return;
      if (!confirm(`Удалить товар #${item.id} навсегда?`)) return;
      const sb = window.portal?.supabase;
      if (!sb) return;
      const { error } = await sb.from(SHOP_TABLE).delete().eq("id", item.id);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
        return;
      }
      editingId = null;
      forceCreate = false;
      uploadedUrl = "";
      await refreshShopData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: items }));
    });

    document.getElementById("se-cancel")?.addEventListener("click", () => {
      editingId = null;
      forceCreate = false;
      uploadedUrl = "";
      renderPanel();
    });

    host.querySelectorAll("[data-pick-shop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingId = btn.getAttribute("data-pick-shop");
        forceCreate = false;
        uploadedUrl = "";
        renderPanel();
      });
    });
  }

  function syncButtons() {
    const canEdit = canEditShop();
    document.querySelectorAll("[data-edit-shop-id]").forEach((btn) => {
      btn.style.display = canEdit ? "" : "none";
    });
  }

  async function syncAll(force = false) {
    const active = canEditShop();
    const key = `${active}|${getUserRole()}|${forceCreate ? "new" : (editingId ?? "")}|${items.length}`;
    if (!force && key === lastStateKey) {
      syncButtons();
      return;
    }
    lastStateKey = key;
    if (active && !items.length) await refreshShopData();
    renderPanel();
    syncButtons();
  }

  function bindOnce() {
    if (bound) return;
    bound = true;
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-edit-shop-id]");
      if (btn && canEditShop()) {
        editingId = btn.getAttribute("data-edit-shop-id");
        forceCreate = false;
        uploadedUrl = "";
        syncAll(true);
        document.getElementById("shop-editor-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      if (e.target.closest("#site-header button, #site-header a, [data-edit-toggle], #edit-mode-btn, .edit-mode-toggle")) {
        setTimeout(() => syncAll(true), 80);
      }
    });
    document.addEventListener("portal:edit-mode-change", () => {
      if (!canEditShop()) {
        editingId = null;
        forceCreate = false;
        uploadedUrl = "";
      }
      syncAll(true);
    });
    setInterval(() => syncAll(false), 500);
  }

  window.initShopEditor = async function initShopEditor(rows) {
    if (Array.isArray(rows)) items = rows;
    bindOnce();
    await syncAll(true);
  };

  window.syncShopEditorButtons = syncButtons;

  document.addEventListener("DOMContentLoaded", () => {
    bindOnce();
    setTimeout(() => syncAll(true), 400);
  });
})();
