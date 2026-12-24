(function () {
  const SHOP_TABLE = "shop_items";
  const SETTINGS_TABLE = "shop_settings";
  const CONTENT_TABLE = "shop_page_content";

  const SEASON_KEY = "morskoe_shop_active_season_v1";
  const CONTENT_KEY = "morskoe_shop_page_content_v1";
  const STAFF_ROLES = new Set(["создатель"]);

  const ALP_BASE = encodeURI("./assets/alp.png");
  const ALP_FALLBACK = encodeURI("./assets/альб.png");
  const PRESET_COSTUME = encodeURI("./assets/сундук костюм.png");
  const PRESET_BOARD = encodeURI("./assets/доскамагаз.png");

  const DEFAULT_SEASONS = [
    { id: "winter", label: "Зима", archived: false },
    { id: "spring", label: "Весна", archived: false },
    { id: "summer", label: "Лето", archived: false },
    { id: "autumn", label: "Осень", archived: false }
  ];

  const DEFAULT_SPHERES = {
    teams: {
      label: "Команды и острова",
      rules: [
        { id: "guard_4", label: "Посещение охраны", step: 4, unit: "посещений", pearls: 1 },
        { id: "hunt_4", label: "Посещение охоты", step: 4, unit: "посещений", pearls: 1 },
        { id: "web_2", label: "Посещение паутинников", step: 2, unit: "посещений", pearls: 1 },
        { id: "host_2", label: "Проведение уроков / игр / легенд", step: 2, unit: "проведений", pearls: 1 },
        { id: "bday_4", label: "Сбор поздравлений с днём рождения", step: 4, unit: "сборов", pearls: 1 }
      ]
    },
    resources: {
      label: "Сдача ресурсов",
      rules: [
        { id: "res_pack", label: "Пополнение фонда по норме", step: 1, unit: "сдач", pearls: 1 },
        { id: "buff_skill", label: "Бафф на навыки (не использован)", step: 1, unit: "шт.", pearls: 4 },
        { id: "buff_growth", label: "Бафф на рост (не использован)", step: 1, unit: "шт.", pearls: 2 }
      ]
    },
    combat: {
      label: "Боевая сфера",
      rules: [
        { id: "train_1", label: "Посещение тренировки / активного бега", step: 1, unit: "посещений", pearls: 1 },
        { id: "run_2", label: "Проведение активного бега", step: 1, unit: "проведений", pearls: 2 },
        { id: "train_host_3", label: "Проведение тренировки", step: 1, unit: "проведений", pearls: 3 },
        { id: "tourney_host_4", label: "Проведение турнира", step: 1, unit: "проведений", pearls: 4 }
      ]
    },
    art: {
      label: "Творчество",
      rules: [
        { id: "art_stage1", label: "Отрисовка на 1 стадию / предмет / клон", step: 1, unit: "работ", pearls: 1 },
        { id: "art_header", label: "Шапка блога", step: 1, unit: "работ", pearls: 2 },
        { id: "art_bg", label: "Фон с нуля", step: 1, unit: "работ", pearls: 4 }
      ]
    }
  };

  const DEFAULT_CONTENT = {
    walletLabel: "Ваш баланс жемчужин",
    pageTitle: "Награды за активность",
    costumesTitle: "Открыть сундучок с костюмами",
    costumesSub: "Сезонные костюмы на срок (1–2 недели)",
    boardsTitle: "Украсить дощечку",
    boardsSub: "Сезонные и ивентовые доски",
    costumesHubImg: PRESET_COSTUME,
    boardsHubImg: PRESET_BOARD,
    seasons: DEFAULT_SEASONS,
    spheres: DEFAULT_SPHERES
  };

  let itemsCache = [];
  let editingId = null;
  let activeTab = "items";
  let itemFilter = "all";
  let activeSeason = "winter";
  let activeSphere = "teams";
  let pageContent = cloneContent(DEFAULT_CONTENT);
  let uploadTargetId = null;
  let lastObjectUrl = null;

  function cloneContent(obj) {
    if (typeof structuredClone === "function") return structuredClone(obj);
    return JSON.parse(JSON.stringify(obj));
  }

  function safeEncodeUrl(raw) {
    const val = String(raw || "").trim();
    if (!val) return null;
    if (/^(https?:\/\/|blob:|data:)/i.test(val)) return val;
    try {
      return encodeURI(decodeURI(val));
    } catch (_) {
      return encodeURI(val);
    }
  }

  function canEditShop() {
    const role = String(window.portal?.role || window.portal?.profile?.role || "").trim().toLowerCase();
    const rolesSet = window.STAFF_ROLES instanceof Set ? window.STAFF_ROLES : STAFF_ROLES;
    const isStaff = typeof window.isStaffRole === "function" ? window.isStaffRole(role) : rolesSet.has(role);
    return isStaff && typeof window.isEditMode === "function" && window.isEditMode();
  }

  function esc(v) {
    return typeof window.escapeHtml === "function"
      ? window.escapeHtml(v)
      : String(v ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
  }

  function getSection(item) {
    const raw = String(item?.section || item?.kind || item?.type || "costumes").toLowerCase();
    return raw.includes("board") || raw.includes("event") || raw.includes("seasonal") || raw.includes("дощ") || raw.includes("доск")
      ? "boards"
      : "costumes";
  }

  function normalizeSeasons(rawList) {
    const source = Array.isArray(rawList) && rawList.length ? rawList : DEFAULT_SEASONS;
    const seenIds = new Set();
    const seenLabels = new Set();
    const result = [];

    for (const s of source) {
      if (!s || typeof s !== "object") continue;
      const id = String(s.id || "").trim() || "winter";
      const label = String(s.label || s.id || "Сезон").trim();
      const labelKey = label.toLowerCase();
      if (seenIds.has(id) || seenLabels.has(labelKey)) continue;
      seenIds.add(id);
      seenLabels.add(labelKey);
      result.push({ id, label, archived: Boolean(s.archived) });
    }
    return result.length ? result : cloneContent(DEFAULT_SEASONS);
  }

  function getSeasons(includeArchived = true) {
    const list = normalizeSeasons(pageContent.seasons);
    return includeArchived ? list : list.filter((s) => !s.archived);
  }

  function ensureActiveSeasonValid() {
    const all = getSeasons(true);
    const activeList = getSeasons(false);
    if (!all.some((s) => s.id === activeSeason)) {
      activeSeason = (activeList[0] || all[0]).id;
    }
  }

  function loadLocalContent() {
    try {
      const saved = JSON.parse(localStorage.getItem(CONTENT_KEY) || "null");
      if (saved && typeof saved === "object") {
        pageContent = {
          ...DEFAULT_CONTENT,
          ...saved,
          seasons: normalizeSeasons(saved.seasons),
          spheres: { ...DEFAULT_SPHERES, ...(saved.spheres || {}) }
        };
      }
    } catch (_) {}
    activeSeason = localStorage.getItem(SEASON_KEY) || "winter";
    ensureActiveSeasonValid();
  }

  function parseOptionsText(raw) {
    const text = String(raw || "").trim();
    if (!text) return null;
    if (text.startsWith("[")) {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : null;
    }
    const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return null;
    return parts.map((p) => {
      const [label, price] = p.split(":").map((x) => x.trim());
      return { label: label || "Срок", price: Math.max(0, Number(price ?? 10)) };
    });
  }

  function formatOptionsText(opts) {
    if (!Array.isArray(opts) || !opts.length) return "1 неделя:10, 2 недели:15";
    return opts.map((o) => `${o.label}:${Number(o.price ?? 0)}`).join(", ");
  }

  function ensureFilePicker() {
    let picker = document.getElementById("se-file-picker");
    if (picker) return picker;
    picker = document.createElement("input");
    picker.type = "file";
    picker.id = "se-file-picker";
    picker.accept = "image/png,image/jpeg,image/webp,image/gif";
    picker.style.display = "none";
    document.body.appendChild(picker);

    picker.addEventListener("change", async () => {
      const file = picker.files?.[0];
      const targetId = uploadTargetId;
      if (!file || !targetId) return;
      const sb = window.portal?.supabase;

      if (lastObjectUrl) {
        URL.revokeObjectURL(lastObjectUrl);
        lastObjectUrl = null;
      }
      let url = URL.createObjectURL(file);
      lastObjectUrl = url;

      if (sb) {
        const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
        const path = `editor/${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
        const { error } = await sb.storage.from("shop").upload(path, file, { upsert: true });
        if (!error) {
          url = sb.storage.from("shop").getPublicUrl(path)?.data?.publicUrl || url;
        }
      }

      const input = document.getElementById(targetId);
      if (input) input.value = url;
      setStatus("Файл выбран — нажмите «Сохранить».");
    });

    return picker;
  }

  function triggerUpload(targetInputId) {
    uploadTargetId = targetInputId;
    const picker = ensureFilePicker();
    picker.value = "";
    picker.click();
  }

  function setStatus(msg) {
    const el = document.getElementById("shop-editor-status");
    if (el) el.textContent = msg;
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll("[data-se-tab]").forEach((btn) => {
      btn.classList.toggle("btn-ghost", btn.dataset.seTab !== tab);
    });
    document.getElementById("se-tab-items").style.display = tab === "items" ? "grid" : "none";
    document.getElementById("se-tab-meta").style.display = tab === "meta" ? "grid" : "none";
    document.getElementById("se-tab-rules").style.display = tab === "rules" ? "grid" : "none";
  }

  function ensurePanel() {
    let panel = document.getElementById("shop-editor-panel");
    if (panel) return panel;

    const main = document.querySelector("main");
    if (!main) return null;

    panel = document.createElement("section");
    panel.id = "shop-editor-panel";
    panel.className = "drawer";
    panel.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;margin-bottom:10px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-mini" data-se-tab="items">Товары</button>
          <button type="button" class="btn btn-ghost btn-mini" data-se-tab="meta">Сезон и хабы</button>
          <button type="button" class="btn btn-ghost btn-mini" data-se-tab="rules">Жемчужины</button>
        </div>
        <span class="muted" id="shop-editor-status"></span>
      </div>

      <div id="se-tab-items" style="display:grid;gap:12px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-mini" data-se-filter="all">Все</button>
            <button type="button" class="btn btn-ghost btn-mini" data-se-filter="costumes">Костюмы</button>
            <button type="button" class="btn btn-ghost btn-mini" data-se-filter="boards">Доски</button>
            <button type="button" class="btn btn-ghost btn-mini" data-se-filter="archived">Архив</button>
          </div>
          <button type="button" class="btn btn-mini" id="shop-new-item-btn">+ Добавить</button>
        </div>

        <form id="shop-editor-form" class="form-grid" style="display:none;padding:12px;border:1px solid var(--border);border-radius:14px;background:#fffafd;">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
            <label>Название<input type="text" id="se-title" required /></label>
            <label>Раздел
              <select id="se-section">
                <option value="costumes">Костюм</option>
                <option value="boards">Доска</option>
              </select>
            </label>
            <label>Сезон<select id="se-season"></select></label>
            <label>Цена<input type="number" id="se-price" min="0" value="10" /></label>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
            <label>ID / подпись<input type="text" id="se-desc" /></label>
            <label id="se-kind-wrap">Вид доски
              <select id="se-kind">
                <option value="seasonal">Сезонная</option>
                <option value="event">Ивентовая</option>
              </select>
            </label>
            <label>Картинка / слой
              <div style="display:flex;gap:6px;">
                <input type="text" id="se-img" style="flex:1;" />
                <button type="button" class="btn btn-ghost btn-mini" id="se-up-item-img">PNG</button>
              </div>
            </label>
            <label>Порядок<input type="number" id="se-sort" value="1" /></label>
          </div>
          <label id="se-opts-wrap">Сроки и цены (1 неделя:10, 2 недели:15)
            <input type="text" id="se-options" />
          </label>
          <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;">
            <label style="display:flex;gap:6px;align-items:center;margin:0;">
              <input type="checkbox" id="se-archived" style="width:auto;" />
              <span>В архив</span>
            </label>
            <button type="submit" class="btn btn-mini">Сохранить</button>
            <button type="button" class="btn btn-ghost btn-mini" id="se-cancel-btn">Отмена</button>
            <button type="button" class="btn btn-ghost btn-mini" id="se-delete-btn" style="display:none;color:#a8384b;">Удалить</button>
          </div>
        </form>

        <div id="shop-editor-list" style="display:grid;gap:8px;"></div>
      </div>

      <div id="se-tab-meta" style="display:none;gap:12px;padding:12px;border:1px solid var(--border);border-radius:14px;background:#fffafd;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <label>Актуальный сезон
            <div style="display:flex;gap:6px;">
              <select id="se-active-season" style="flex:1;"></select>
              <button type="button" class="btn btn-ghost btn-mini" id="se-add-season-btn" title="Добавить сезон">+</button>
            </div>
          </label>
          <label>Хаб костюмов
            <div style="display:flex;gap:6px;">
              <input type="text" id="se-hub-costumes" style="flex:1;" />
              <button type="button" class="btn btn-ghost btn-mini" id="se-up-hub-costumes">PNG</button>
            </div>
          </label>
          <label>Хаб досок
            <div style="display:flex;gap:6px;">
              <input type="text" id="se-hub-boards" style="flex:1;" />
              <button type="button" class="btn btn-ghost btn-mini" id="se-up-hub-boards">PNG</button>
            </div>
          </label>
        </div>

        <div style="display:grid;gap:6px;">
          <div class="muted">Сезоны и архив по годам (ID сохраняется для привязки товаров):</div>
          <div id="se-seasons-list" style="display:grid;gap:6px;"></div>
        </div>

        <div><button type="button" class="btn btn-mini" id="shop-save-meta-btn">Сохранить всё</button></div>
      </div>

      <div id="se-tab-rules" style="display:none;gap:10px;padding:12px;border:1px solid var(--border);border-radius:14px;background:#fffafd;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;" id="se-sphere-tabs"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input type="text" id="se-sphere-label" placeholder="Название сферы" style="max-width:240px;" />
          <button type="button" class="btn btn-ghost btn-mini" id="se-add-sphere-btn">+ Сфера</button>
          <button type="button" class="btn btn-ghost btn-mini" id="se-add-rule-btn">+ Правило</button>
        </div>
        <div id="se-rules-list" style="display:grid;gap:6px;"></div>
        <div><button type="button" class="btn btn-mini" id="shop-save-rules-btn">Сохранить всё</button></div>
      </div>
    `;

    main.appendChild(panel);

    panel.querySelectorAll("[data-se-tab]").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.dataset.seTab));
    });
    panel.querySelectorAll("[data-se-filter]").forEach((b) => {
      b.addEventListener("click", () => {
        itemFilter = b.dataset.seFilter;
        panel.querySelectorAll("[data-se-filter]").forEach((x) => x.classList.toggle("btn-ghost", x !== b));
        renderEditorList();
      });
    });

    document.getElementById("shop-new-item-btn")?.addEventListener("click", () => openForm(null));
    document.getElementById("se-cancel-btn")?.addEventListener("click", closeForm);
    document.getElementById("se-delete-btn")?.addEventListener("click", deleteCurrent);
    document.getElementById("shop-editor-form")?.addEventListener("submit", saveForm);
    document.getElementById("se-section")?.addEventListener("change", syncFormKind);

    document.getElementById("se-up-item-img")?.addEventListener("click", () => triggerUpload("se-img"));
    document.getElementById("se-up-hub-costumes")?.addEventListener("click", () => triggerUpload("se-hub-costumes"));
    document.getElementById("se-up-hub-boards")?.addEventListener("click", () => triggerUpload("se-hub-boards"));

    document.getElementById("se-active-season")?.addEventListener("change", (e) => {
      activeSeason = e.target.value;
    });

    document.getElementById("se-add-season-btn")?.addEventListener("click", () => {
      const label = prompt("Название сезона (например, Зима 2027):");
      if (!label || !label.trim()) return;
      const cleanLabel = label.trim();
      const exists = getSeasons(true).some((s) => s.label.toLowerCase() === cleanLabel.toLowerCase());
      if (exists) {
        setStatus("Такой сезон уже есть.");
        return;
      }
      const id = cleanLabel.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, "_") + "_" + Date.now().toString().slice(-3);
      pageContent.seasons = normalizeSeasons([...getSeasons(true), { id, label: cleanLabel, archived: false }]);
      activeSeason = id;
      syncMetaInputs();
      setStatus("Сезон добавлен — нажмите «Сохранить всё».");
    });

    document.getElementById("shop-save-meta-btn")?.addEventListener("click", saveMetaAndRules);
    document.getElementById("shop-save-rules-btn")?.addEventListener("click", saveMetaAndRules);

    document.getElementById("se-add-sphere-btn")?.addEventListener("click", () => {
      const label = prompt("Название сферы:");
      if (!label || !label.trim()) return;
      const key = "sphere_" + Date.now().toString().slice(-4);
      pageContent.spheres[key] = { label: label.trim(), rules: [] };
      activeSphere = key;
      renderRulesEditor();
    });

    document.getElementById("se-add-rule-btn")?.addEventListener("click", () => {
      const cur = pageContent.spheres[activeSphere];
      if (!cur) return;
      cur.rules = [...(cur.rules || []), { id: "rule_" + Date.now(), label: "Правило", step: 1, unit: "шт.", pearls: 1 }];
      renderRulesEditor();
    });

    syncMetaInputs();
    renderRulesEditor();
    return panel;
  }

  function syncFormKind() {
    const isCostume = document.getElementById("se-section")?.value === "costumes";
    const kindWrap = document.getElementById("se-kind-wrap");
    const optsWrap = document.getElementById("se-opts-wrap");
    if (kindWrap) kindWrap.style.display = isCostume ? "none" : "";
    if (optsWrap) optsWrap.style.display = isCostume ? "" : "none";
  }

  function renderSeasonsList() {
    const listEl = document.getElementById("se-seasons-list");
    if (!listEl) return;
    const seasons = getSeasons(true);

    listEl.innerHTML = seasons
      .map((s) => {
        const isCurrent = s.id === activeSeason;
        return `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:#fff;">
            <div>
              <strong>${esc(s.label)}</strong>
              <span class="muted"> · ${esc(s.id)}${isCurrent ? " · текущий" : ""}${s.archived ? " · архив" : ""}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-ghost btn-mini" data-season-rename="${esc(s.id)}">✎</button>
              <button type="button" class="btn btn-ghost btn-mini" data-season-archive="${esc(s.id)}">${s.archived ? "Вернуть" : "В архив"}</button>
              <button type="button" class="btn btn-ghost btn-mini" data-season-delete="${esc(s.id)}" style="color:#a8384b;">Удалить</button>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-season-rename]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.seasonRename;
        const list = getSeasons(true);
        const target = list.find((s) => s.id === id);
        if (!target) return;
        const nextLabel = prompt("Новое название сезона:", target.label);
        if (!nextLabel || !nextLabel.trim()) return;
        target.label = nextLabel.trim();
        pageContent.seasons = normalizeSeasons(list);
        syncMetaInputs();
        setStatus("Название обновлено — нажмите «Сохранить всё».");
      });
    });

    listEl.querySelectorAll("[data-season-archive]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.seasonArchive;
        const list = getSeasons(true);
        const target = list.find((s) => s.id === id);
        if (!target) return;
        const nextArchived = !target.archived;
        if (nextArchived && list.filter((s) => !s.archived).length <= 1) {
          setStatus("Нельзя отправить в архив единственный активный сезон.");
          return;
        }
        target.archived = nextArchived;
        pageContent.seasons = normalizeSeasons(list);
        ensureActiveSeasonValid();
        syncMetaInputs();
        setStatus(nextArchived ? "Сезон в архиве — нажмите «Сохранить всё»." : "Сезон возвращён — нажмите «Сохранить всё».");
      });
    });

    listEl.querySelectorAll("[data-season-delete]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.seasonDelete;
        const list = getSeasons(true);
        if (list.length <= 1) {
          setStatus("Нельзя удалить последний сезон.");
          return;
        }
        const target = list.find((s) => s.id === id);
        if (!target) return;
        if (!confirm(`Удалить сезон «${target.label}»? Товары с этим ID останутся в базе.`)) return;
        pageContent.seasons = list.filter((s) => s.id !== id);
        ensureActiveSeasonValid();
        syncMetaInputs();
        setStatus("Сезон удалён — нажмите «Сохранить всё».");
      });
    });
  }

  function syncMetaInputs() {
    pageContent.seasons = normalizeSeasons(pageContent.seasons);
    ensureActiveSeasonValid();

    const activeSeasons = getSeasons(false);
    const allSeasons = getSeasons(true);

    const activeSel = document.getElementById("se-active-season");
    const itemSel = document.getElementById("se-season");
    if (activeSel) {
      activeSel.innerHTML = activeSeasons
        .map((s) => `<option value="${esc(s.id)}" ${s.id === activeSeason ? "selected" : ""}>${esc(s.label)}</option>`)
        .join("");
    }
    if (itemSel) {
      itemSel.innerHTML = allSeasons
        .map((s) => `<option value="${esc(s.id)}">${esc(s.label)}${s.archived ? " (архив)" : ""}</option>`)
        .join("");
    }
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val ?? "";
    };
    setVal("se-hub-costumes", pageContent.costumesHubImg);
    setVal("se-hub-boards", pageContent.boardsHubImg);
    renderSeasonsList();
  }

  function collectRulesFromDom() {
    const spheres = pageContent.spheres || DEFAULT_SPHERES;
    const cur = spheres[activeSphere];
    if (!cur) return;
    const labelEl = document.getElementById("se-sphere-label");
    if (labelEl) cur.label = labelEl.value.trim() || activeSphere;

    const rules = Array.isArray(cur.rules) ? cur.rules : [];
    document.querySelectorAll("#se-rules-list [data-ri]").forEach((inp) => {
      const i = Number(inp.dataset.ri);
      const f = inp.dataset.rf;
      if (!rules[i]) return;
      rules[i][f] = f === "step" || f === "pearls" ? Math.max(1, Number(inp.value || 1)) : inp.value.trim();
    });
  }

  function renderRulesEditor() {
    const tabsEl = document.getElementById("se-sphere-tabs");
    const listEl = document.getElementById("se-rules-list");
    const labelEl = document.getElementById("se-sphere-label");
    if (!tabsEl || !listEl) return;

    const spheres = pageContent.spheres || DEFAULT_SPHERES;
    const keys = Object.keys(spheres);
    if (!spheres[activeSphere]) activeSphere = keys[0];

    tabsEl.innerHTML = keys
      .map(
        (k) =>
          `<button type="button" class="btn ${k === activeSphere ? "" : "btn-ghost"} btn-mini" data-se-sp="${esc(k)}">${esc(spheres[k].label)}</button>`
      )
      .join("");
    tabsEl.querySelectorAll("[data-se-sp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        collectRulesFromDom();
        activeSphere = btn.dataset.seSp;
        renderRulesEditor();
      });
    });

    const cur = spheres[activeSphere];
    if (labelEl) {
      labelEl.value = cur?.label || "";
      labelEl.onchange = collectRulesFromDom;
    }

    const rules = Array.isArray(cur?.rules) ? cur.rules : [];
    listEl.innerHTML = rules
      .map(
        (r, i) => `
      <div style="display:grid;grid-template-columns:2fr 70px 92px 70px auto;gap:6px;align-items:center;">
        <input type="text" data-ri="${i}" data-rf="label" value="${esc(r.label)}" />
        <input type="number" min="1" data-ri="${i}" data-rf="step" value="${Number(r.step || 1)}" />
        <input type="text" data-ri="${i}" data-rf="unit" value="${esc(r.unit || "")}" />
        <input type="number" min="1" data-ri="${i}" data-rf="pearls" value="${Number(r.pearls || 1)}" />
        <button type="button" class="btn btn-ghost btn-mini" data-rdel="${i}" style="color:#a8384b;">×</button>
      </div>
    `
      )
      .join("");

    listEl.querySelectorAll("[data-rf]").forEach((inp) => {
      inp.onchange = collectRulesFromDom;
    });
    listEl.querySelectorAll("[data-rdel]").forEach((btn) => {
      btn.onclick = () => {
        collectRulesFromDom();
        rules.splice(Number(btn.dataset.rdel), 1);
        renderRulesEditor();
      };
    });
  }

  async function saveMetaAndRules() {
    collectRulesFromDom();
    const sb = window.portal?.supabase;
    pageContent.seasons = normalizeSeasons(pageContent.seasons);
    ensureActiveSeasonValid();
    activeSeason = document.getElementById("se-active-season")?.value || activeSeason;
    pageContent.costumesHubImg = safeEncodeUrl(document.getElementById("se-hub-costumes")?.value) || PRESET_COSTUME;
    pageContent.boardsHubImg = safeEncodeUrl(document.getElementById("se-hub-boards")?.value) || PRESET_BOARD;

    localStorage.setItem(SEASON_KEY, activeSeason);
    localStorage.setItem(CONTENT_KEY, JSON.stringify(pageContent));

    if (sb) {
      const [cRes, sRes] = await Promise.all([
        sb.from(CONTENT_TABLE).upsert({ id: "shop", data: pageContent, updated_at: new Date().toISOString() }),
        sb.from(SETTINGS_TABLE).upsert({ id: "default", active_season: activeSeason, updated_at: new Date().toISOString() })
      ]);
      if (cRes.error || sRes.error) {
        setStatus(`Сохранено локально (БД: ${(cRes.error || sRes.error).message})`);
        return;
      }
    }
    syncMetaInputs();
    setStatus("Сохранено в БД.");
    document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: itemsCache }));
  }

  function closeForm() {
    editingId = null;
    const form = document.getElementById("shop-editor-form");
    if (form) form.style.display = "none";
  }

  function openForm(item) {
    switchTab("items");
    const form = document.getElementById("shop-editor-form");
    if (!form) return;
    editingId = item?.id ?? null;

    syncMetaInputs();
    document.getElementById("se-title").value = item?.title || item?.name || "";
    document.getElementById("se-section").value = getSection(item || {});
    document.getElementById("se-season").value = String(item?.season || activeSeason);
    document.getElementById("se-price").value = String(item?.price ?? item?.cost ?? 10);
    document.getElementById("se-desc").value = item?.code_or_desc || item?.description || "";
    document.getElementById("se-kind").value = item?.kind === "event" ? "event" : "seasonal";
    document.getElementById("se-img").value = item?.image_url || item?.image_path || item?.image || "";
    document.getElementById("se-sort").value = String(item?.sort_order ?? itemsCache.length + 1);
    document.getElementById("se-archived").checked = Boolean(item?.is_archived);
    document.getElementById("se-options").value = formatOptionsText(item?.options);
    syncFormKind();

    const delBtn = document.getElementById("se-delete-btn");
    if (delBtn) delBtn.style.display = editingId ? "" : "none";

    form.style.display = "grid";
    document.getElementById("se-title")?.focus();
  }

  function buildPayload() {
    const sec = document.getElementById("se-section").value;
    const options = sec === "costumes" ? parseOptionsText(document.getElementById("se-options").value) : null;
    const imgVal = safeEncodeUrl(document.getElementById("se-img").value);

    return {
      title: document.getElementById("se-title").value.trim(),
      section: sec,
      kind: sec === "costumes" ? "costume" : document.getElementById("se-kind").value || "seasonal",
      season: String(document.getElementById("se-season").value || activeSeason),
      code_or_desc: document.getElementById("se-desc").value.trim() || null,
      price: Number(document.getElementById("se-price").value || 0),
      options,
      is_active: true,
      is_archived: Boolean(document.getElementById("se-archived").checked),
      image_url: imgVal,
      sort_order: Number(document.getElementById("se-sort").value || 0),
      updated_at: new Date().toISOString()
    };
  }

  async function saveForm(e) {
    e.preventDefault();
    const sb = window.portal?.supabase;
    if (!sb) return;

    let payload;
    try {
      payload = buildPayload();
    } catch (err) {
      setStatus(`Ошибка формата: ${err.message}`);
      return;
    }
    if (!payload.title) return;

    const res = editingId
      ? await sb.from(SHOP_TABLE).update(payload).eq("id", editingId)
      : await sb.from(SHOP_TABLE).insert(payload);

    if (res.error) {
      setStatus(`Ошибка сохранения: ${res.error.message}`);
      return;
    }

    closeForm();
    setStatus("Сохранено.");
    await reloadItems();
  }

  async function toggleArchive(item) {
    const sb = window.portal?.supabase;
    if (!sb || !item?.id) return;
    const { error } = await sb
      .from(SHOP_TABLE)
      .update({ is_archived: !Boolean(item.is_archived), updated_at: new Date().toISOString() })
      .eq("id", item.id);
    if (!error) {
      setStatus(item.is_archived ? "Возвращено" : "В архиве");
      await reloadItems();
    }
  }

  async function deleteCurrent() {
    const sb = window.portal?.supabase;
    if (!sb || !editingId) return;
    const { error } = await sb.from(SHOP_TABLE).delete().eq("id", editingId);
    if (!error) {
      closeForm();
      setStatus("Удалено");
      await reloadItems();
    }
  }

  function renderEditorList() {
    const list = document.getElementById("shop-editor-list");
    if (!list) return;

    const filtered = itemsCache.filter((item) => {
      if (itemFilter === "archived") return Boolean(item.is_archived);
      if (itemFilter === "costumes") return !item.is_archived && getSection(item) === "costumes";
      if (itemFilter === "boards") return !item.is_archived && getSection(item) === "boards";
      return true;
    });

    if (!filtered.length) {
      list.innerHTML = `<div class="muted">Пусто.</div>`;
      return;
    }

    list.innerHTML = filtered
      .map((item) => {
        const sec = getSection(item);
        const thumb =
          sec === "costumes"
            ? `<span style="position:relative;display:inline-block;width:28px;height:42px;vertical-align:middle;margin-right:8px;border:1px solid var(--border);border-radius:6px;overflow:hidden;background:#fff8fb;">
             <img src="${ALP_BASE}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${ALP_FALLBACK}';}" />
             ${item.image_url ? `<img src="${esc(item.image_url)}" alt="" style="position:relative;width:100%;height:100%;object-fit:contain;" onerror="this.style.display='none'" />` : ""}
           </span>`
            : "";

        return `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;padding:8px 12px;border:1px solid var(--border);border-radius:12px;background:#fff;">
          <div style="display:flex;align-items:center;">
            ${thumb}
            <div>
              <strong>${esc(item.title || item.name || "Без названия")}</strong>
              <span class="muted"> · ${esc(item.season || "winter")}${item.is_archived ? " · архив" : ""}</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-ghost btn-mini" data-se-arch="${esc(item.id)}">${item.is_archived ? "Вернуть" : "В архив"}</button>
            <button type="button" class="btn btn-ghost btn-mini" data-se-edit="${esc(item.id)}">✎</button>
          </div>
        </div>
      `;
      })
      .join("");

    list.querySelectorAll("[data-se-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = itemsCache.find((x) => String(x.id) === String(btn.dataset.seEdit));
        if (found) openForm(found);
      });
    });

    list.querySelectorAll("[data-se-arch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = itemsCache.find((x) => String(x.id) === String(btn.dataset.seArch));
        if (found) toggleArchive(found);
      });
    });
  }

  async function reloadItems() {
    const sb = window.portal?.supabase;
    if (!sb) return;

    const [itemsRes, settingsRes, contentRes] = await Promise.all([
      sb.from(SHOP_TABLE).select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      sb.from(SETTINGS_TABLE).select("active_season").eq("id", "default").maybeSingle(),
      sb.from(CONTENT_TABLE).select("data").eq("id", "shop").maybeSingle()
    ]);

    if (itemsRes.error) {
      setStatus(`Ошибка загрузки товаров: ${itemsRes.error.message}`);
      return;
    }
    if (!settingsRes.error && settingsRes.data?.active_season) activeSeason = String(settingsRes.data.active_season);
    if (!contentRes.error && contentRes.data?.data && typeof contentRes.data.data === "object") {
      pageContent = {
        ...DEFAULT_CONTENT,
        ...contentRes.data.data,
        seasons: normalizeSeasons(contentRes.data.data.seasons),
        spheres: { ...DEFAULT_SPHERES, ...(contentRes.data.data.spheres || {}) }
      };
    }

    itemsCache = itemsRes.data || [];
    syncMetaInputs();
    renderRulesEditor();
    renderEditorList();
    syncShopEditorButtons();
    document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: itemsCache }));
  }

  function openEditorForItemId(itemId) {
    const found = itemsCache.find((x) => String(x.id) === String(itemId));
    const panel = ensurePanel();
    if (panel) {
      panel.style.display = "";
      panel.classList.add("open");
    }
    openForm(found || null);
    panel?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function syncShopEditorButtons() {
    const allowed = canEditShop();
    document.querySelectorAll("[data-edit-shop-id]").forEach((btn) => {
      btn.style.display = allowed ? "" : "none";
    });
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-edit-shop-id]");
    if (!btn || !canEditShop()) return;
    e.preventDefault();
    e.stopPropagation();
    openEditorForItemId(btn.dataset.editShopId);
  });

  async function initShopEditor(initialItems) {
    loadLocalContent();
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
      syncMetaInputs();
      renderRulesEditor();
      renderEditorList();
      if (!itemsCache.length) await reloadItems();
    }
  }

  window.initShopEditor = initShopEditor;
  window.syncShopEditorButtons = syncShopEditorButtons;

  document.addEventListener("portal:edit-mode-change", () => {
    initShopEditor(itemsCache);
  });
})();
