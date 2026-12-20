(function () {
  const SHOP_TABLE = "shop_items";
  const SETTINGS_TABLE = "shop_settings";
  const BUCKET_CANDIDATES = ["shop-assets", "shop", "shop-items", "images", "medals", "public", "avatars"];
  const ARCHIVE_KEY = "morskoe_shop_archived_ids_v1";
  const SEASON_KEY = "morskoe_shop_active_season_v1";
  const CAT_BASE = "./assets/alb.png";

  const SEASONS = [
    { id: "winter", label: "Зима" },
    { id: "spring", label: "Весна" },
    { id: "summer", label: "Лето" }
  ];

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
  let filterSection = "all";
  let filterSeason = "all";
  let filterQuery = "";
  let draftOptions = [
    { label: "1 неделя", price: 10 },
    { label: "2 недели", price: 15 }
  ];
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

  function normalizeSeason(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (s === "spring" || s === "весна") return "spring";
    if (s === "summer" || s === "лето") return "summer";
    if (s === "winter" || s === "зима") return "winter";
    return "winter";
  }

  function getActiveSeason() {
    const fromSelect = document.getElementById("activeSeasonSelect")?.value;
    const saved = localStorage.getItem(SEASON_KEY);
    return normalizeSeason(fromSelect || saved || "winter");
  }

  function getOrderedSeasons() {
    const active = getActiveSeason();
    const cur = SEASONS.find((s) => s.id === active) || SEASONS[0];
    const rest = SEASONS.filter((s) => s.id !== cur.id);
    return [cur, ...rest];
  }

  function seasonOptionsHtml(selectedId, includeAll = false) {
    const ordered = getOrderedSeasons();
    const active = getActiveSeason();
    const head = includeAll
      ? `<option value="all" ${selectedId === "all" ? "selected" : ""}>Все сезоны (активный сверху)</option>`
      : "";
    return (
      head +
      ordered
        .map(
          (s) =>
            `<option value="${s.id}" ${selectedId === s.id ? "selected" : ""}>${s.label}${s.id === active ? " ★" : ""}</option>`
        )
        .join("")
    );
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

  function getItemSection(item) {
    const raw = String(item?.section || item?.kind || item?.type || "costumes").toLowerCase();
    return raw.includes("board") || raw.includes("дощ") || raw.includes("доск") ? "boards" : "costumes";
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

  async function uploadShopImage(file, section, season) {
    const sb = window.portal?.supabase;
    if (!sb || !file) return { error: new Error("Нет клиента Supabase или файла.") };
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const filePath = `${section || "costumes"}/${normalizeSeason(season)}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    let lastErr = null;
    for (const bucket of BUCKET_CANDIDATES) {
      const { error } = await sb.storage.from(bucket).upload(filePath, file, {
        cacheControl: "3600",
        upsert: true,
        contentType: file.type || "image/png"
      });
      if (!error) {
        const { data } = sb.storage.from(bucket).getPublicUrl(filePath);
        return { url: data?.publicUrl || "", bucket };
      }
      lastErr = error;
    }
    return { error: lastErr || new Error("Не удалось загрузить картинку в Storage.") };
  }

  function readOptionsFromDom() {
    const rows = [...document.querySelectorAll("#se-options-list .se-opt-row")];
    if (!rows.length) return draftOptions.slice();
    return rows
      .map((row) => ({
        label: row.querySelector(".se-opt-label")?.value.trim() || "",
        price: Number(row.querySelector(".se-opt-price")?.value || 0)
      }))
      .filter((o) => o.label);
  }

  function renderOptionsDom(section) {
    const wrap = document.getElementById("se-options-wrap");
    const boardPriceWrap = document.getElementById("se-board-price-wrap");
    const list = document.getElementById("se-options-list");
    if (!wrap || !boardPriceWrap || !list) return;

    const isBoards = section === "boards";
    boardPriceWrap.style.display = isBoards ? "" : "none";
    wrap.style.display = isBoards ? "none" : "";
    if (isBoards) return;

    list.innerHTML = draftOptions
      .map(
        (opt, idx) => `
          <div class="se-opt-row" data-idx="${idx}" style="display:grid;grid-template-columns:1fr 120px auto;gap:8px;margin-bottom:6px;">
            <input type="text" class="se-opt-label" value="${esc(opt.label)}" placeholder="Срок (например: 1 неделя)" />
            <input type="number" class="se-opt-price" min="0" step="1" value="${Number(opt.price ?? 0)}" placeholder="Цена" />
            <button type="button" class="se-btn se-btn-ghost se-opt-del">✕</button>
          </div>
        `
      )
      .join("");

    list.querySelectorAll(".se-opt-del").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.closest(".se-opt-row")?.dataset.idx);
        draftOptions = readOptionsFromDom().filter((_, i) => i !== idx);
        if (!draftOptions.length) draftOptions = [{ label: "1 неделя", price: 10 }];
        renderOptionsDom("costumes");
      });
    });
  }

  function updateMediaPreview(section, url) {
    const box = document.getElementById("se-preview-box");
    if (!box) return;
    const clean = String(url || "").trim();
    if (section === "boards") {
      box.innerHTML = `
        <div style="width:220px;aspect-ratio:904/247;border-radius:10px;overflow:hidden;border:1px solid #f0d4df;background:#f8e8ef;display:flex;align-items:center;justify-content:center;">
          ${clean ? `<img src="${esc(clean)}" alt="" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.opacity=0.25" />` : `<span style="font-size:0.75rem;color:#7a5c68;">904×247</span>`}
        </div>
      `;
      return;
    }
    box.innerHTML = `
      <div style="position:relative;width:68px;height:102px;border-radius:10px;overflow:hidden;border:1px solid #f0d4df;background:#fff;">
        <img src="${CAT_BASE}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;" onerror="this.style.display='none'" />
        ${clean ? `<img src="${esc(clean)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;" onerror="this.style.opacity=0.25" />` : ""}
      </div>
    `;
  }

  function buildPayload(sample, values, isUpdate) {
    const payload = {};
    const has = (k) => Object.prototype.hasOwnProperty.call(sample, k);

    if (has("title") || !has("name")) payload.title = values.title;
    if (has("name")) payload.name = values.title;

    if (has("section")) payload.section = values.section;
    if (has("kind")) payload.kind = values.section;

    if (has("code_or_desc")) payload.code_or_desc = values.desc || null;
    if (has("description")) payload.description = values.desc || null;

    if (has("price") || !has("cost")) {
      payload.price = values.section === "boards" ? values.price : (values.options[0]?.price ?? values.price);
    }
    if (has("cost")) payload.cost = payload.price;

    if (has("options")) payload.options = values.section === "costumes" ? values.options : [];
    if (has("is_active")) payload.is_active = values.isActive;

    if (has("season") || (!has("category") && !has("group_key"))) payload.season = values.season || null;
    if (has("category")) payload.category = values.season || null;

    if (has("image_url") || !has("image_path")) payload.image_url = values.image || null;
    if (has("image_path")) payload.image_path = values.image || null;

    if (has("stock") && isUpdate) payload.stock = values.stock;
    if (has("sort_order")) payload.sort_order = values.sortOrder;
    if (has("updated_at")) payload.updated_at = new Date().toISOString();

    return payload;
  }

  function renderQuickList() {
    const listEl = document.getElementById("se-quick-list");
    if (!listEl) return;

    const activeSeason = getActiveSeason();
    const q = filterQuery.trim().toLowerCase();
    const filtered = items
      .filter((it) => {
        const sec = getItemSection(it);
        const sea = normalizeSeason(it.season || it.category || activeSeason);
        if (filterSection !== "all" && sec !== filterSection) return false;
        if (filterSeason !== "all" && sea !== filterSeason) return false;
        if (!q) return true;
        return (
          String(it.id).toLowerCase().includes(q) ||
          String(it.title || it.name || "").toLowerCase().includes(q) ||
          String(it.code_or_desc || it.description || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aCur = normalizeSeason(a.season || a.category) === activeSeason ? 0 : 1;
        const bCur = normalizeSeason(b.season || b.category) === activeSeason ? 0 : 1;
        if (aCur !== bCur) return aCur - bCur;
        return Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
      });

    if (!filtered.length) {
      listEl.innerHTML = `<div style="color:#7a5c68;font-size:0.85rem;">Позиции не найдены.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((it) => {
        const active = !forceCreate && String(it.id) === String(editingId);
        const arch = isItemArchived(it);
        const secLabel = getItemSection(it) === "boards" ? "Доска" : "Костюм";
        const sea = normalizeSeason(it.season || it.category || activeSeason);
        const pin = sea === activeSeason ? " ★" : "";
        return `
          <button type="button" data-pick-shop="${esc(it.id)}" style="
            text-align:left;
            padding:7px 10px;
            border-radius:12px;
            border:1px solid ${active ? "#d96b94" : "#f0d4df"};
            background:${active ? "#ffe8f0" : "#fff"};
            color:#3c2630;
            cursor:pointer;
            font-size:0.84rem;
            display:flex;
            justify-content:space-between;
            gap:8px;
            align-items:center;
          ">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              <strong>#${esc(it.id)}</strong> ${esc(it.title || it.name || "Без названия")}
            </span>
            <span style="font-size:0.75rem;color:#7a5c68;white-space:nowrap;">
              ${secLabel} · ${esc(sea)}${pin}${arch ? " · скрыт" : ""}
            </span>
          </button>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-pick-shop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const picked = items.find((x) => String(x.id) === String(btn.dataset.pickShop));
        editingId = btn.dataset.pickShop;
        forceCreate = false;
        uploadedUrl = "";
        draftOptions =
          Array.isArray(picked?.options) && picked.options.length
            ? picked.options.map((o) => ({ label: o.label || "", price: Number(o.price ?? 0) }))
            : [
                { label: "1 неделя", price: 10 },
                { label: "2 недели", price: 15 }
              ];
        renderPanel();
      });
    });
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

    const activeSeason = getActiveSeason();
    const activeSeasonLabel = SEASONS.find((s) => s.id === activeSeason)?.label || activeSeason;
    const archived = isItemArchived(item);
    const sectionVal = item ? getItemSection(item) : "costumes";
    const titleVal = item?.title ?? item?.name ?? "";
    const descVal = item?.code_or_desc ?? item?.description ?? "";
    const priceVal = item?.price ?? item?.cost ?? 35;
    const seasonVal = normalizeSeason(item?.season ?? item?.category ?? item?.group_key ?? activeSeason);
    const stockVal = item?.stock ?? "";
    const orderVal = item?.sort_order ?? items.length + 1;
    const imgVal = uploadedUrl || item?.image_url || item?.image_path || item?.image || "";
    const activeVal = item ? item.is_active !== false && !archived : true;

    const archivedChips = items.filter(isItemArchived);
    const archivedHtml = archivedChips.length
      ? archivedChips
          .map(
            (a) =>
              `<button type="button" class="se-btn se-btn-ghost se-btn-sm" data-pick-shop="${esc(a.id)}">#${esc(a.id)} ${esc(a.title || a.name || "")}</button>`
          )
          .join("")
      : `<span style="color:#7a5c68;font-size:0.82rem;">Архив пуст.</span>`;

    host.innerHTML = `
      <div style="
        margin-top:22px;
        border:2px solid #d96b94;
        border-radius:20px;
        background:#fff8fa;
        color:#3c2630;
        padding:20px;
        box-shadow:0 8px 24px rgba(180,76,115,0.08);
      ">
        <style>
          #shop-editor-panel .se-btn{border:none;border-radius:10px;padding:8px 14px;font-weight:600;cursor:pointer;background:#d96b94;color:#fff;font:inherit;}
          #shop-editor-panel .se-btn:hover{background:#b44c73;}
          #shop-editor-panel .se-btn-ghost{background:#fff;color:#3c2630;border:1px solid #f0d4df;}
          #shop-editor-panel .se-btn-sm{padding:5px 10px;font-size:0.82rem;}
          #shop-editor-panel label{display:grid;gap:4px;font-size:0.84rem;font-weight:600;}
          #shop-editor-panel input,#shop-editor-panel select,#shop-editor-panel textarea{padding:8px 10px;border-radius:10px;border:1px solid #f0d4df;background:#fff;color:#3c2630;font:inherit;}
        </style>

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:14px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <h3 style="margin:0;font-size:1.1rem;">${item ? `Редактор товара #${esc(item.id)}` : "Новый товар"}</h3>
            <button type="button" class="se-btn se-btn-sm" id="se-add-new">+ Добавить товар</button>
            <span style="padding:3px 9px;border-radius:999px;background:#ffe8f0;border:1px solid #f0d4df;font-size:0.8rem;font-weight:700;">
              ★ В закрепе сверху: ${esc(activeSeasonLabel)}
            </span>
          </div>
          <span style="color:#7a5c68;font-size:0.82rem;">роль: ${esc(getUserRole() || "—")} · ${esc(SHOP_TABLE)}</span>
        </div>

        <div style="display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:16px;align-items:start;">
          <div style="background:#fff;border:1px solid #f0d4df;border-radius:16px;padding:12px;">
            <div style="font-weight:700;font-size:0.88rem;margin-bottom:8px;">Позиции каталога (${items.length})</div>
            <div style="display:grid;gap:6px;margin-bottom:8px;">
              <input type="search" id="se-filter-q" value="${esc(filterQuery)}" placeholder="Поиск по названию или ID..." />
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <select id="se-filter-sec">
                  <option value="all" ${filterSection === "all" ? "selected" : ""}>Все разделы</option>
                  <option value="costumes" ${filterSection === "costumes" ? "selected" : ""}>Костюмы</option>
                  <option value="boards" ${filterSection === "boards" ? "selected" : ""}>Дощечки</option>
                </select>
                <select id="se-filter-sea">${seasonOptionsHtml(filterSeason, true)}</select>
              </div>
            </div>
            <div id="se-quick-list" style="display:grid;gap:6px;max-height:360px;overflow:auto;"></div>
          </div>

          <form id="shop-edit-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;background:#fff;border:1px solid #f0d4df;border-radius:16px;padding:14px;">
            <label>
              Название
              <input type="text" id="se-title" value="${esc(titleVal)}" required />
            </label>
            <label>
              Раздел
              <select id="se-section">
                <option value="costumes" ${sectionVal === "costumes" ? "selected" : ""}>Сундучок с костюмами</option>
                <option value="boards" ${sectionVal === "boards" ? "selected" : ""}>Украсить дощечку</option>
              </select>
            </label>
            <label>
              Сезон
              <select id="se-season">${seasonOptionsHtml(seasonVal, false)}</select>
            </label>
            <label>
              ID костюма / описание
              <input type="text" id="se-desc" value="${esc(descVal)}" placeholder="ID 8163 / Смена плашки" />
            </label>
            <label>
              Порядок
              <input type="number" id="se-order" value="${esc(orderVal)}" />
            </label>
            <label>
              Остаток (пусто = ∞)
              <input type="number" min="0" id="se-stock" value="${esc(stockVal)}" />
            </label>

            <div id="se-board-price-wrap" style="grid-column:1 / -1;">
              <label>
                Цена (жемчужин)
                <input type="number" min="0" step="1" id="se-price" value="${esc(priceVal)}" style="max-width:220px;" />
              </label>
            </div>

            <div id="se-options-wrap" style="grid-column:1 / -1;padding:10px;border-radius:12px;background:#fff8fa;border:1px solid #f0d4df;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
                <strong style="font-size:0.86rem;">Варианты срока и цены</strong>
                <button type="button" class="se-btn se-btn-ghost se-btn-sm" id="se-add-opt">+ Вариант</button>
              </div>
              <div id="se-options-list"></div>
            </div>

            <div style="grid-column:1 / -1;display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:10px;border-radius:12px;background:#fff8fa;border:1px solid #f0d4df;">
              <div id="se-preview-box"></div>
              <div style="flex:1 1 240px;display:grid;gap:6px;">
                <label style="margin:0;">
                  Ссылка на картинку
                  <input type="text" id="se-img" value="${esc(imgVal)}" placeholder="./assets/item.png или https://..." />
                </label>
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                  <input type="file" id="se-img-file" accept="image/*" style="max-width:230px;padding:4px;" />
                  <button type="button" class="se-btn se-btn-ghost se-btn-sm" id="se-upload-btn">Загрузить</button>
                  <button type="button" class="se-btn se-btn-ghost se-btn-sm" data-preset-img="./assets/costumes-chest.png">Сундучок</button>
                  <button type="button" class="se-btn se-btn-ghost se-btn-sm" data-preset-img="./assets/board-chest.png">Дощечка</button>
                  <span style="color:#7a5c68;font-size:0.8rem;" id="se-upload-status"></span>
                </div>
              </div>
            </div>

            <label style="grid-column:1 / -1;display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" id="se-active" ${activeVal ? "checked" : ""} />
              <span>Активна в каталоге (видна игрокам)</span>
            </label>

            <div style="display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;align-items:center;">
              <button type="submit" class="se-btn">${item ? "Сохранить товар" : "Создать товар"}</button>
              ${
                item
                  ? archived
                    ? `<button type="button" class="se-btn se-btn-ghost" id="se-unarchive">Вернуть из архива</button>`
                    : `<button type="button" class="se-btn se-btn-ghost" id="se-archive">В архив (скрыть)</button>`
                  : ""
              }
              ${
                item
                  ? `<button type="button" class="se-btn se-btn-ghost" id="se-delete" style="border-color:#d96b94;color:#b44c73;">Удалить навсегда</button>`
                  : ""
              }
              ${item ? `<button type="button" class="se-btn se-btn-ghost" id="se-cancel">Сбросить выбор</button>` : ""}
              <span style="color:#7a5c68;font-size:0.84rem;" id="se-status"></span>
            </div>
          </form>
        </div>

        <div style="margin-top:14px;padding-top:12px;border-top:1px dashed #f0d4df;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span style="color:#7a5c68;font-size:0.82rem;">В архиве (${archivedChips.length}):</span>
          ${archivedHtml}
        </div>
      </div>
    `;

    renderQuickList();
    renderOptionsDom(sectionVal);
    updateMediaPreview(sectionVal, imgVal);

    const statusEl = document.getElementById("se-status");
    const sectionSelect = document.getElementById("se-section");
    const imgInput = document.getElementById("se-img");
    const uploadStatus = document.getElementById("se-upload-status");

    document.getElementById("se-filter-q")?.addEventListener("input", (e) => {
      filterQuery = e.target.value;
      renderQuickList();
    });
    document.getElementById("se-filter-sec")?.addEventListener("change", (e) => {
      filterSection = e.target.value;
      renderQuickList();
    });
    document.getElementById("se-filter-sea")?.addEventListener("change", (e) => {
      filterSeason = e.target.value;
      renderQuickList();
    });

    sectionSelect?.addEventListener("change", () => {
      renderOptionsDom(sectionSelect.value);
      updateMediaPreview(sectionSelect.value, imgInput?.value || "");
    });

    document.getElementById("se-add-opt")?.addEventListener("click", () => {
      draftOptions = readOptionsFromDom();
      draftOptions.push({ label: "1 неделя", price: 10 });
      renderOptionsDom("costumes");
    });

    imgInput?.addEventListener("input", () => {
      updateMediaPreview(sectionSelect?.value || "costumes", imgInput.value);
    });

    host.querySelectorAll("[data-preset-img]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-preset-img") || "";
        if (imgInput) imgInput.value = url;
        uploadedUrl = url;
        updateMediaPreview(sectionSelect?.value || "costumes", url);
      });
    });

    document.getElementById("se-add-new")?.addEventListener("click", () => {
      editingId = null;
      forceCreate = true;
      uploadedUrl = "";
      draftOptions = [
        { label: "1 неделя", price: 10 },
        { label: "2 недели", price: 15 }
      ];
      renderPanel();
    });

    document.getElementById("se-upload-btn")?.addEventListener("click", async () => {
      const file = document.getElementById("se-img-file")?.files?.[0];
      if (!file) {
        if (uploadStatus) uploadStatus.textContent = "Сначала выбери файл.";
        return;
      }
      if (uploadStatus) uploadStatus.textContent = "Загрузка...";
      const res = await uploadShopImage(
        file,
        sectionSelect?.value || "costumes",
        document.getElementById("se-season")?.value || activeSeason
      );
      if (res.error) {
        if (uploadStatus) uploadStatus.textContent = `Ошибка: ${res.error.message}`;
        return;
      }
      uploadedUrl = res.url;
      if (imgInput) imgInput.value = res.url;
      updateMediaPreview(sectionSelect?.value || "costumes", res.url);
      if (uploadStatus) uploadStatus.textContent = `Загружено в ${res.bucket}`;
    });

    document.getElementById("shop-edit-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sb = window.portal?.supabase;
      if (!sb || !canEditShop()) return;

      const section = sectionSelect?.value || "costumes";
      const season = normalizeSeason(document.getElementById("se-season").value);
      const stockRaw = document.getElementById("se-stock").value.trim();
      const isActive = Boolean(document.getElementById("se-active").checked);

      const values = {
        title: document.getElementById("se-title").value.trim(),
        section,
        season,
        desc: document.getElementById("se-desc").value.trim(),
        price: Number(document.getElementById("se-price").value || 0),
        options: readOptionsFromDom(),
        stock: stockRaw === "" ? null : Number(stockRaw),
        sortOrder: Number(document.getElementById("se-order").value || 0),
        image: (imgInput?.value || "").trim(),
        isActive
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

      const savedId = res.data?.id ?? item?.id;
      const archSet = loadArchivedIds();
      if (savedId != null) {
        if (isActive) archSet.delete(String(savedId));
        else archSet.add(String(savedId));
        saveArchivedIds(archSet);
      }

      editingId = savedId ?? null;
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
        if (error && statusEl) statusEl.textContent = `Локально скрыто, БД: ${error.message}`;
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
    const key = `${active}|${getUserRole()}|${getActiveSeason()}|${forceCreate ? "new" : (editingId ?? "")}|${items.length}`;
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
        const id = btn.getAttribute("data-edit-shop-id");
        const picked = items.find((x) => String(x.id) === String(id));
        editingId = id;
        forceCreate = false;
        uploadedUrl = "";
        draftOptions =
          Array.isArray(picked?.options) && picked.options.length
            ? picked.options.map((o) => ({ label: o.label || "", price: Number(o.price ?? 0) }))
            : [
                { label: "1 неделя", price: 10 },
                { label: "2 недели", price: 15 }
              ];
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
    document.addEventListener("change", async (e) => {
      if (e.target?.id === "activeSeasonSelect" && canEditShop()) {
        const sb = window.portal?.supabase;
        const season = normalizeSeason(e.target.value);
        localStorage.setItem(SEASON_KEY, season);
        if (sb) {
          await sb.from(SETTINGS_TABLE).upsert({ id: "default", active_season: season, updated_at: new Date().toISOString() });
        }
        lastStateKey = "";
        renderPanel();
      }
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
