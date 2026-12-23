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
    { id: "winter", label: "Зима" },
    { id: "spring", label: "Весна" },
    { id: "summer", label: "Лето" },
    { id: "autumn", label: "Осень" }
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
    pageIntro:
      "Политика Морского племени подразумевает награждение тех, кто работает. За вклад в племя помимо медалей вы можете получить сезонные костюмы, доски-статусы и украшения.",
    costumesTitle: "Открыть сундучок с костюмами",
    costumesSub: "Сезонные костюмы на срок (1–2 недели)",
    boardsTitle: "Украсить дощечку",
    boardsSub: "Сезонные и ивентовые доски, украшения",
    costumesHubImg: PRESET_COSTUME,
    boardsHubImg: PRESET_BOARD,
    seasons: DEFAULT_SEASONS,
    spheres: DEFAULT_SPHERES
  };

  let itemsCache = [];
  let editingId = null;
  let activeSeason = "winter";
  let activeSphere = "teams";
  let pageContent = structuredClone(DEFAULT_CONTENT);
  let uploadTargetId = null;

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
    return raw.includes("board") || raw.includes("decor") || raw.includes("event") || raw.includes("seasonal") || raw.includes("дощ") || raw.includes("доск")
      ? "boards"
      : "costumes";
  }

  function getSeasons() {
    const list = Array.isArray(pageContent.seasons) && pageContent.seasons.length ? pageContent.seasons : DEFAULT_SEASONS;
    return list.map((s) => ({ id: String(s.id || "winter"), label: String(s.label || s.id || "Сезон") }));
  }

  function loadLocalContent() {
    try {
      const saved = JSON.parse(localStorage.getItem(CONTENT_KEY) || "null");
      if (saved && typeof saved === "object") {
        pageContent = {
          ...DEFAULT_CONTENT,
          ...saved,
          spheres: { ...DEFAULT_SPHERES, ...(saved.spheres || {}) }
        };
      }
    } catch (_) {}
    activeSeason = localStorage.getItem(SEASON_KEY) || "winter";
  }

  function parseOptionsText(raw) {
    const text = String(raw || "").trim();
    if (!text) return null;
    if (text.startsWith("[")) {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error("JSON вариантов должен быть массивом.");
      return parsed;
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
      const statusEl = document.getElementById("shop-editor-status");
      const sb = window.portal?.supabase;
      let url = URL.createObjectURL(file);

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
      if (statusEl) statusEl.textContent = "Файл загружен. Не забудьте нажать «Сохранить».";
    });

    return picker;
  }

  function triggerUpload(targetInputId) {
    uploadTargetId = targetInputId;
    const picker = ensureFilePicker();
    picker.value = "";
    picker.click();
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
          <button type="button" class="btn btn-ghost btn-mini" id="shop-save-meta-btn">Сохранить страницу и сезон</button>
          <button type="button" class="btn btn-ghost btn-mini" id="shop-reload-btn">Обновить из БД</button>
        </div>
      </div>

      <p class="muted" id="shop-editor-status" style="margin:8px 0 12px;">Выберите позицию для правки или добавьте новую.</p>

      <div id="shop-meta-box" style="display:grid;gap:10px;margin-bottom:16px;padding:14px;border:1px solid var(--border);border-radius:14px;background:#fffafd;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <label>Актуальный сезон
            <div style="display:flex;gap:6px;">
              <select id="se-active-season" style="flex:1;"></select>
              <button type="button" class="btn btn-ghost btn-mini" id="se-add-season-btn">+ Сезон</button>
            </div>
          </label>
          <label>Заголовок страницы<input type="text" id="se-page-title" /></label>
          <label>Подпись баланса<input type="text" id="se-wallet-label" /></label>
        </div>
        <label>Строчка «Политика Морского племени подразумевает...»
          <textarea id="se-page-intro" rows="2"></textarea>
        </label>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
          <label>Картинка хаба костюмов
            <div style="display:flex;gap:6px;">
              <input type="text" id="se-hub-costumes" style="flex:1;" />
              <button type="button" class="btn btn-ghost btn-mini" id="se-up-hub-costumes">Файл</button>
            </div>
          </label>
          <label>Картинка хаба досок
            <div style="display:flex;gap:6px;">
              <input type="text" id="se-hub-boards" style="flex:1;" />
              <button type="button" class="btn btn-ghost btn-mini" id="se-up-hub-boards">Файл</button>
            </div>
          </label>
        </div>

        <div style="border-top:1px dashed var(--border);padding-top:10px;display:grid;gap:8px;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;">
            <strong>Правила пополнения жемчужин (чек-боксы в модалке)</strong>
            <div style="display:flex;gap:6px;flex-wrap:wrap;" id="se-sphere-tabs"></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="se-sphere-label" placeholder="Название сферы" style="max-width:260px;" />
            <button type="button" class="btn btn-ghost btn-mini" id="se-add-sphere-btn">+ Сфера</button>
            <button type="button" class="btn btn-ghost btn-mini" id="se-add-rule-btn">+ Правило</button>
          </div>
          <div id="se-rules-list" style="display:grid;gap:6px;"></div>
        </div>
      </div>

      <form id="shop-editor-form" class="form-grid" style="display:none;margin-bottom:16px;padding:14px;border:1px solid var(--border);border-radius:14px;background:#fffafd;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <label>Название<input type="text" id="se-title" required /></label>
          <label>Раздел
            <select id="se-section">
              <option value="costumes">Костюмы</option>
              <option value="boards">Дощечки</option>
            </select>
          </label>
          <label>Сезон<select id="se-season"></select></label>
          <label>Порядок<input type="number" id="se-sort" value="1" /></label>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <label>ID / описание<input type="text" id="se-desc" placeholder="ID 8163" /></label>
          <label>Базовая цена<input type="number" id="se-price" min="0" value="10" /></label>
          <label>Слой костюма / картинка доски
            <div style="display:flex;gap:6px;">
              <input type="text" id="se-img" style="flex:1;" placeholder="${PRESET_COSTUME}" />
              <button type="button" class="btn btn-ghost btn-mini" id="se-up-item-img">PNG</button>
            </div>
          </label>
          <label id="se-kind-wrap">Вид доски
            <select id="se-kind">
              <option value="seasonal">Сезонные</option>
              <option value="event">Ивентовые</option>
              <option value="decor">Украшения</option>
            </select>
          </label>
        </div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;">
          <label style="display:flex;gap:6px;align-items:center;margin:0;">
            <input type="checkbox" id="se-active" checked style="width:auto;" />
            <span>Активна</span>
          </label>
          <label style="display:flex;gap:6px;align-items:center;margin:0;">
            <input type="checkbox" id="se-archived" style="width:auto;" />
            <span>В архиве</span>
          </label>
          <button type="button" class="btn btn-ghost btn-mini" id="se-preset-costume">Пресет: сундучок</button>
          <button type="button" class="btn btn-ghost btn-mini" id="se-preset-board">Пресет: дощечка</button>
        </div>
        <label>Варианты срока и цены (формат: 1 неделя:10, 2 недели:15 или JSON)
          <textarea id="se-options" rows="2" placeholder="1 неделя:10, 2 недели:15"></textarea>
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
    document.getElementById("shop-save-meta-btn")?.addEventListener("click", saveMetaAndRules);
    document.getElementById("se-cancel-btn")?.addEventListener("click", closeForm);
    document.getElementById("se-delete-btn")?.addEventListener("click", deleteCurrent);
    document.getElementById("shop-editor-form")?.addEventListener("submit", saveForm);

    document.getElementById("se-section")?.addEventListener("change", syncKindVisibility);
    document.getElementById("se-up-hub-costumes")?.addEventListener("click", () => triggerUpload("se-hub-costumes"));
    document.getElementById("se-up-hub-boards")?.addEventListener("click", () => triggerUpload("se-hub-boards"));
    document.getElementById("se-up-item-img")?.addEventListener("click", () => triggerUpload("se-img"));

    document.getElementById("se-preset-costume")?.addEventListener("click", () => {
      document.getElementById("se-img").value = PRESET_COSTUME;
    });
    document.getElementById("se-preset-board")?.addEventListener("click", () => {
      document.getElementById("se-img").value = PRESET_BOARD;
    });

    document.getElementById("se-add-season-btn")?.addEventListener("click", () => {
      const label = prompt("Название сезона:");
      if (!label || !label.trim()) return;
      const id = label.trim().toLowerCase().replace(/[^a-zа-яё0-9]+/gi, "_") + "_" + Date.now().toString().slice(-3);
      pageContent.seasons = [...getSeasons(), { id, label: label.trim() }];
      activeSeason = id;
      syncMetaInputs();
    });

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
      cur.rules = [...(cur.rules || []), { id: "rule_" + Date.now(), label: "Новое правило", step: 1, unit: "шт.", pearls: 1 }];
      renderRulesEditor();
    });

    syncMetaInputs();
    renderRulesEditor();
    return panel;
  }

  function syncKindVisibility() {
    const isCostume = document.getElementById("se-section")?.value === "costumes";
    const kindWrap = document.getElementById("se-kind-wrap");
    if (kindWrap) kindWrap.style.display = isCostume ? "none" : "";
  }

  function syncMetaInputs() {
    const seasons = getSeasons();
    const activeSel = document.getElementById("se-active-season");
    const itemSel = document.getElementById("se-season");
    if (activeSel) {
      activeSel.innerHTML = seasons.map((s) => `<option value="${esc(s.id)}" ${s.id === activeSeason ? "selected" : ""}>${esc(s.label)}</option>`).join("");
    }
    if (itemSel) {
      itemSel.innerHTML = seasons.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join("");
    }
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ""; };
    setVal("se-page-title", pageContent.pageTitle);
    setVal("se-wallet-label", pageContent.walletLabel);
    setVal("se-page-intro", pageContent.pageIntro);
    setVal("se-hub-costumes", pageContent.costumesHubImg);
    setVal("se-hub-boards", pageContent.boardsHubImg);
  }

  function renderRulesEditor() {
    const tabsEl = document.getElementById("se-sphere-tabs");
    const listEl = document.getElementById("se-rules-list");
    const labelEl = document.getElementById("se-sphere-label");
    if (!tabsEl || !listEl) return;

    const spheres = pageContent.spheres || DEFAULT_SPHERES;
    const keys = Object.keys(spheres);
    if (!spheres[activeSphere]) activeSphere = keys[0];

    tabsEl.innerHTML = keys.map((k) => `
      <button type="button" class="btn ${k === activeSphere ? "" : "btn-ghost"} btn-mini" data-se-sp="${esc(k)}">${esc(spheres[k].label)}</button>
    `).join("");
    tabsEl.querySelectorAll("[data-se-sp]").forEach((btn) => {
      btn.addEventListener("click", () => { activeSphere = btn.dataset.seSp; renderRulesEditor(); });
    });

    const cur = spheres[activeSphere];
    if (labelEl) {
      labelEl.value = cur?.label || "";
      labelEl.onchange = () => { if (cur) { cur.label = labelEl.value.trim() || activeSphere; renderRulesEditor(); } };
    }

    const rules = Array.isArray(cur?.rules) ? cur.rules : [];
    listEl.innerHTML = rules.map((r, i) => `
      <div style="display:grid;grid-template-columns:2fr 74px 96px 74px auto;gap:6px;align-items:center;">
        <input type="text" data-ri="${i}" data-rf="label" value="${esc(r.label)}" />
        <input type="number" min="1" data-ri="${i}" data-rf="step" value="${Number(r.step || 1)}" title="Шаг" />
        <input type="text" data-ri="${i}" data-rf="unit" value="${esc(r.unit || "")}" title="Единицы" />
        <input type="number" min="1" data-ri="${i}" data-rf="pearls" value="${Number(r.pearls || 1)}" title="Жемчужин" />
        <button type="button" class="btn btn-ghost btn-mini" data-rdel="${i}" style="color:#a8384b;">×</button>
      </div>
    `).join("");

    listEl.querySelectorAll("[data-rf]").forEach((inp) => {
      inp.onchange = () => {
        const i = Number(inp.dataset.ri);
        const f = inp.dataset.rf;
        if (!rules[i]) return;
        rules[i][f] = (f === "step" || f === "pearls") ? Math.max(1, Number(inp.value || 1)) : inp.value.trim();
      };
    });
    listEl.querySelectorAll("[data-rdel]").forEach((btn) => {
      btn.onclick = () => { rules.splice(Number(btn.dataset.rdel), 1); renderRulesEditor(); };
    });
  }

  async function saveMetaAndRules() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("shop-editor-status");

    activeSeason = document.getElementById("se-active-season")?.value || activeSeason;
    pageContent.pageTitle = document.getElementById("se-page-title")?.value.trim() || DEFAULT_CONTENT.pageTitle;
    pageContent.walletLabel = document.getElementById("se-wallet-label")?.value.trim() || DEFAULT_CONTENT.walletLabel;
    pageContent.pageIntro = document.getElementById("se-page-intro")?.value.trim() || DEFAULT_CONTENT.pageIntro;
    pageContent.costumesHubImg = document.getElementById("se-hub-costumes")?.value.trim() || PRESET_COSTUME;
    pageContent.boardsHubImg = document.getElementById("se-hub-boards")?.value.trim() || PRESET_BOARD;

    localStorage.setItem(SEASON_KEY, activeSeason);
    localStorage.setItem(CONTENT_KEY, JSON.stringify(pageContent));

    if (sb) {
      const [cRes, sRes] = await Promise.all([
        sb.from(CONTENT_TABLE).upsert({ id: "shop", data: pageContent, updated_at: new Date().toISOString() }),
        sb.from(SETTINGS_TABLE).upsert({ id: "default", active_season: activeSeason, updated_at: new Date().toISOString() })
      ]);
      if (cRes.error || sRes.error) {
        if (statusEl) statusEl.textContent = `Сохранено локально (БД: ${(cRes.error || sRes.error).message})`;
        return;
      }
    }
    if (statusEl) statusEl.textContent = "Страница, сезон и правила сохранены.";
    document.dispatchEvent(new CustomEvent("portal:shop-updated", { detail: itemsCache }));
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

    syncMetaInputs();
    document.getElementById("se-title").value = item?.title || item?.name || "";
    document.getElementById("se-section").value = getSection(item || {});
    document.getElementById("se-season").value = String(item?.season || activeSeason);
    document.getElementById("se-sort").value = String(item?.sort_order ?? (itemsCache.length + 1));
    document.getElementById("se-desc").value = item?.code_or_desc || item?.description || "";
    document.getElementById("se-price").value = String(item?.price ?? item?.cost ?? 10);
    document.getElementById("se-kind").value = item?.kind || "seasonal";
    document.getElementById("se-img").value = item?.image_url || item?.image_path || item?.image || "";
    document.getElementById("se-active").checked = item?.is_active !== false;
    document.getElementById("se-archived").checked = Boolean(item?.is_archived);
    document.getElementById("se-options").value = formatOptionsText(item?.options);
    syncKindVisibility();

    const delBtn = document.getElementById("se-delete-btn");
    if (delBtn) delBtn.style.display = editingId ? "" : "none";

    form.style.display = "grid";
    document.getElementById("se-title")?.focus();
  }

  function buildPayload() {
    const sec = document.getElementById("se-section").value;
    const options = sec === "costumes" ? parseOptionsText(document.getElementById("se-options").value) : null;
    const imgVal = document.getElementById("se-img").value.trim();

    return {
      title: document.getElementById("se-title").value.trim(),
      section: sec,
      kind: sec === "costumes" ? "costume" : (document.getElementById("se-kind").value || "seasonal"),
      season: String(document.getElementById("se-season").value || activeSeason),
      code_or_desc: document.getElementById("se-desc").value.trim() || null,
      price: Number(document.getElementById("se-price").value || 0),
      options,
      is_active: Boolean(document.getElementById("se-active").checked),
      is_archived: Boolean(document.getElementById("se-archived").checked),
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

  async function toggleArchive(item) {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("shop-editor-status");
    if (!sb || !item?.id) return;
    const nextArchived = !Boolean(item.is_archived);
    const { error } = await sb.from(SHOP_TABLE).update({ is_archived: nextArchived, updated_at: new Date().toISOString() }).eq("id", item.id);
    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка архивации: ${error.message}`;
      return;
    }
    if (statusEl) statusEl.textContent = nextArchived ? "Перенесено в архив." : "Возвращено из архива.";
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

    list.innerHTML = itemsCache.map((item) => {
      const sec = getSection(item);
      const thumb = sec === "costumes"
        ? `<span style="position:relative;display:inline-block;width:30px;height:45px;vertical-align:middle;margin-right:8px;border:1px solid var(--border);border-radius:6px;overflow:hidden;background:#fff8fb;">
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
              <span class="muted"> · ${esc(sec)} · ${esc(item.season || "winter")} · ${item.is_archived ? "в архиве" : (item.is_active === false ? "скрыта" : "активна")}</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-ghost btn-mini" data-se-arch="${esc(item.id)}">${item.is_archived ? "Вернуть" : "В архив"}</button>
            <button type="button" class="btn btn-ghost btn-mini" data-se-edit="${esc(item.id)}">Править</button>
          </div>
        </div>
      `;
    }).join("");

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
    const statusEl = document.getElementById("shop-editor-status");
    if (!sb) return;

    const [itemsRes, settingsRes, contentRes] = await Promise.all([
      sb.from(SHOP_TABLE).select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      sb.from(SETTINGS_TABLE).select("active_season").eq("id", "default").maybeSingle(),
      sb.from(CONTENT_TABLE).select("data").eq("id", "shop").maybeSingle()
    ]);

    if (itemsRes.error) {
      if (statusEl) statusEl.textContent = `Ошибка загрузки: ${itemsRes.error.message}`;
      return;
    }

    if (!settingsRes.error && settingsRes.data?.active_season) activeSeason = String(settingsRes.data.active_season);
    if (!contentRes.error && contentRes.data?.data && typeof contentRes.data.data === "object") {
      pageContent = { ...DEFAULT_CONTENT, ...contentRes.data.data, spheres: { ...DEFAULT_SPHERES, ...(contentRes.data.data.spheres || {}) } };
    }

    itemsCache = itemsRes.data || [];
    syncMetaInputs();
    renderRulesEditor();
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
