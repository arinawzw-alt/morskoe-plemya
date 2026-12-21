(function () {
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

  const GROUP_OPTIONS = [
    ["team_medals", "Командные"],
    ["island_medals", "Островные"],
    ["resource_medals", "Ресурсы"],
    ["req_step_medals", "Требования (степенные)"],
    ["non_degree", "Нестепенные"],
    ["squad_medals", "Отрядные"],
    ["merit_medals", "За заслуги перед племенем"],
    ["event_medals", "Ивенты"],
    ["archive_medals", "Архив"]
  ];

  const BUCKET_CANDIDATES = ["medals", "medal-icons", "medal_icons", "images", "public", "avatars"];
  const ARCHIVE_MEM_KEY = "morskoe_medals_archive_prev_group_v1";
  const SECTION_SETTINGS_KEY = "morskoe_medals_section_settings_v1";

  let medalsList = [];
  let rulesMap = new Map();
  let editingCode = null;
  let forceCreateMode = false;
  let activeTab = "medal"; // medal | rules | sections
  let previewAsPlayer = false;
  let isDirty = false;
  let lastStateKey = "";
  let bound = false;
  let uploadedImagePath = "";

  function esc(v) {
    if (typeof escapeHtml === "function") return escapeHtml(v);
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadArchiveMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(ARCHIVE_MEM_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch (_) {
      return {};
    }
  }

  function saveArchiveMap(map) {
    try {
      localStorage.setItem(ARCHIVE_MEM_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function defaultSectionSettings() {
    const out = {};
    for (const [key] of GROUP_OPTIONS) {
      out[key] = { visible: true, showInChips: true };
    }
    return out;
  }

  function loadSectionSettings() {
    const base = defaultSectionSettings();
    try {
      const raw = JSON.parse(localStorage.getItem(SECTION_SETTINGS_KEY) || "{}");
      if (raw && typeof raw === "object") {
        for (const [key, val] of Object.entries(raw)) {
          if (!base[key]) base[key] = { visible: true, showInChips: true };
          if (typeof val?.visible === "boolean") base[key].visible = val.visible;
          if (typeof val?.showInChips === "boolean") base[key].showInChips = val.showInChips;
        }
      }
    } catch (_) {}
    return base;
  }

  function saveSectionSettings(next) {
    try {
      localStorage.setItem(SECTION_SETTINGS_KEY, JSON.stringify(next));
    } catch (_) {}
    window.portalMedalSections = next;
    document.dispatchEvent(new CustomEvent("portal:sections-updated", { detail: next }));
  }

  async function syncSectionSettingsToDb(next) {
    const sb = window.portal?.supabase;
    if (!sb) return;
    const rows = Object.entries(next).map(([group_key, cfg], idx) => ({
      group_key,
      sort_order: idx + 1,
      is_visible: cfg.visible !== false,
      is_chip_visible: cfg.showInChips !== false
    }));
    const { error } = await sb
      .from("medal_section_settings")
      .upsert(rows, { onConflict: "group_key" });
    if (error && !/does not exist|relation/i.test(error.message)) {
      console.warn("medal_section_settings upsert:", error.message);
    }
  }

  async function loadSectionSettingsFromDb() {
    const sb = window.portal?.supabase;
    const local = loadSectionSettings();
    window.portalMedalSections = local;
    if (!sb) return local;
    const { data, error } = await sb
      .from("medal_section_settings")
      .select("group_key,is_visible,is_chip_visible");
    if (error || !Array.isArray(data) || !data.length) return local;
    const merged = { ...local };
    for (const row of data) {
      const k = String(row.group_key);
      merged[k] = {
        visible: row.is_visible !== false,
        showInChips: row.is_chip_visible !== false
      };
    }
    try {
      localStorage.setItem(SECTION_SETTINGS_KEY, JSON.stringify(merged));
    } catch (_) {}
    window.portalMedalSections = merged;
    document.dispatchEvent(new CustomEvent("portal:sections-updated", { detail: merged }));
    return merged;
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
      const candidates = header.querySelectorAll("button, a, [role='button'], input[type='checkbox']");
      for (const el of candidates) {
        if (el.type === "checkbox" && el.checked && /edit|редакт/i.test(el.id + el.name + (el.dataset.edit || ""))) {
          return true;
        }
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

  function canEditMedals() {
    if (!isEditModeActive()) return false;
    const role = getUserRole();
    if (!role) return Boolean(window.portal?.supabase);
    return STAFF_ROLES.has(role) || role.includes("модерат") || role.includes("админ");
  }

  function ensureHost() {
    let host = document.getElementById("medal-editor-panel");
    if (host) return host;
    const main = document.querySelector("main") || document.body;
    host = document.createElement("section");
    host.id = "medal-editor-panel";
    host.style.display = "none";
    main.appendChild(host);
    return host;
  }

  function confirmDiscardIfDirty() {
    if (!isDirty) return true;
    return confirm("Есть несохранённые изменения в форме медали. Продолжить без сохранения?");
  }

  async function refreshData() {
    const sb = window.portal?.supabase;
    if (!sb) return;

    const [mRes, rRes] = await Promise.all([
      sb.from("medals").select("*").order("code").limit(300),
      sb.from("medal_requirement_rules").select("*").limit(1000)
    ]);

    if (!mRes.error && Array.isArray(mRes.data)) {
      medalsList = mRes.data;
    }
    if (!rRes.error && Array.isArray(rRes.data)) {
      const nextMap = new Map();
      rRes.data
        .slice()
        .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
        .forEach((r) => {
          const k = String(r.medal_code);
          const arr = nextMap.get(k) || [];
          arr.push(r);
          nextMap.set(k, arr);
        });
      rulesMap = nextMap;
    }
    await loadSectionSettingsFromDb();
  }

  function parseNullableNum(val) {
    const s = String(val ?? "").trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function validateTiers(t3, t2, t1) {
    const nums = [t3, t2, t1].filter((v) => v != null);
    if (nums.some((v) => v < 0)) return "Пороги степеней не могут быть отрицательными.";
    if (t3 != null && t2 != null && t3 > t2) return "Порог 3 степени больше порога 2 степени.";
    if (t2 != null && t1 != null && t2 > t1) return "Порог 2 степени больше порога 1 степени.";
    if (t3 != null && t1 != null && t3 > t1) return "Порог 3 степени больше порога 1 степени.";
    return "";
  }

  function extractStorageLocation(urlOrPath) {
    const s = String(urlOrPath || "").trim();
    if (!s || s.startsWith("./") || s.startsWith("../")) return null;
    for (const bucket of BUCKET_CANDIDATES) {
      const marker = `/storage/v1/object/public/${bucket}/`;
      const idx = s.indexOf(marker);
      if (idx !== -1) {
        return { bucket, path: decodeURIComponent(s.slice(idx + marker.length).split("?")[0]) };
      }
    }
    return null;
  }

  async function removeStorageObject(loc) {
    const sb = window.portal?.supabase;
    if (!sb || !loc?.bucket || !loc?.path) return;
    try {
      await sb.storage.from(loc.bucket).remove([loc.path]);
    } catch (_) {}
  }

  async function uploadMedalImage(file, medalCode, previousImageUrl = "") {
    const sb = window.portal?.supabase;
    if (!sb || !file) return { error: new Error("Нет клиента Supabase или файла.") };

    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const safeCode = String(medalCode || "medal").replace(/[^a-zA-Z0-9_-]/g, "") || "medal";
    const filePath = `${safeCode}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    let lastErr = null;
    for (const bucket of BUCKET_CANDIDATES) {
      const { error } = await sb.storage.from(bucket).upload(filePath, file, {
        cacheControl: "3600",
        upsert: true
      });
      if (!error) {
        const prevLoc = extractStorageLocation(previousImageUrl);
        if (prevLoc && !(prevLoc.bucket === bucket && prevLoc.path === filePath)) {
          await removeStorageObject(prevLoc);
        }
        const { data } = sb.storage.from(bucket).getPublicUrl(filePath);
        return { url: data?.publicUrl || "", bucket, path: filePath };
      }
      lastErr = error;
    }

    return {
      error: lastErr || new Error("Не удалось загрузить файл ни в один бакет Storage.")
    };
  }

  function makeRuleId(medalCode) {
    const safe = String(medalCode || "medal").replace(/[^a-zA-Z0-9_-]/g, "");
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `rule_${safe}_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `rule_${safe}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }

  async function archiveMedal(medal, archive = true) {
    const sb = window.portal?.supabase;
    if (!sb || !medal) return { error: new Error("Нет доступа к БД.") };

    const codeStr = String(medal.code);
    const mem = loadArchiveMap();

    let targetGroup = "archive_medals";
    if (!archive) {
      targetGroup = mem[codeStr] || "team_medals";
      delete mem[codeStr];
    } else if (medal.group_key && medal.group_key !== "archive_medals") {
      mem[codeStr] = medal.group_key;
    }
    saveArchiveMap(mem);

    const payload = { group_key: targetGroup };
    if ("is_archived" in medal) payload.is_archived = archive;

    const { error } = await sb.from("medals").update(payload).eq("code", medal.code);
    return { error };
  }

  function renderPanel() {
    const host = ensureHost();
    const active = canEditMedals();

    if (!active) {
      host.innerHTML = "";
      host.style.display = "none";
      return;
    }

    const wasVisible = host.style.display === "block" && host.querySelector("#medal-editor-shell");
    const focusedInside = host.contains(document.activeElement);
    if (wasVisible && focusedInside) return;

    host.style.display = "block";
    const m =
      !forceCreateMode && editingCode != null
        ? medalsList.find((x) => String(x.code) === String(editingCode)) || null
        : null;

    const isArchived = m?.group_key === "archive_medals" || Boolean(m?.is_archived);
    const codeVal = m?.code ?? "";
    const titleVal = m?.title ?? "";
    const descVal = m?.description ?? "";
    const groupVal = m?.group_key ?? "team_medals";
    const imgVal = uploadedImagePath || m?.image_path || (codeVal ? `./medals/${codeVal}.png` : "");
    const t3Val = m?.tier_3 ?? "";
    const t2Val = m?.tier_2 ?? "";
    const t1Val = m?.tier_1 ?? "";
    const selfRep = Boolean(m?.self_reportable);
    const reqNoProg = Boolean(m?.requestable_without_progress);
    const rules = m ? rulesMap.get(String(m.code)) || [] : [];
    const accrualVal = m?.accrual_mode || (selfRep ? "self_report" : "commander");
    const sections = loadSectionSettings();

    const groupCounts = new Map();
    medalsList.forEach((x) => {
      const k = String(x.group_key || "other");
      groupCounts.set(k, (groupCounts.get(k) || 0) + 1);
    });

    const quickSelectOpts = [
      `<option value="">— Выбрать медаль для правки —</option>`,
      ...medalsList.map(
        (x) => `<option value="${esc(x.code)}" ${String(x.code) === String(codeVal) && !forceCreateMode ? "selected" : ""}>#${esc(x.code)} · ${esc(x.title || "")}</option>`
      )
    ].join("");

    const groupOpts = GROUP_OPTIONS.map(
      ([val, label]) =>
        `<option value="${esc(val)}" ${groupVal === val ? "selected" : ""}>${esc(label)}</option>`
    ).join("");

    const archivedList = medalsList.filter(
      (x) => x.group_key === "archive_medals" || Boolean(x.is_archived)
    );

    const archivedChips = archivedList.length
      ? archivedList
          .map(
            (a) => `
              <button type="button" class="subtab-btn btn-sm" data-pick-medal="${esc(a.code)}">
                #${esc(a.code)} ${esc(a.title || "")}
              </button>
            `
          )
          .join("")
      : `<span class="muted" style="font-size:0.82rem;">Архив пуст.</span>`;

    const rulesRows = rules.length
      ? rules
          .map(
            (r) => `
              <div data-rule-row="${esc(r.id)}" style="display:grid;grid-template-columns:2fr 80px 80px auto auto auto;gap:6px;align-items:center;padding:7px 10px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--border);font-size:0.86rem;">
                <input type="text" class="mr-edit-label" value="${esc(r.label || "")}" placeholder="Текст пункта" style="margin:0;" />
                <input type="number" step="any" class="mr-edit-points" value="${esc(r.points ?? 0)}" placeholder="Баллы" style="margin:0;" />
                <input type="text" class="mr-edit-unit" value="${esc(r.unit || "шт.")}" placeholder="Ед." style="margin:0;" />
                <label style="display:flex;gap:4px;align-items:center;margin:0;font-size:0.8rem;white-space:nowrap;">
                  <input type="checkbox" class="mr-edit-self" ${r.is_self_report ? "checked" : ""} />
                  <span>самоотпись</span>
                </label>
                <button type="button" class="subtab-btn btn-sm" data-save-rule-id="${esc(r.id)}">Сохранить</button>
                <button type="button" class="subtab-btn btn-sm" data-del-rule-id="${esc(r.id)}">Удалить</button>
              </div>
            `
          )
          .join("")
      : `<div class="muted" style="font-size:0.85rem;">Правил для этой медали пока нет.</div>`;

    const sectionRows = GROUP_OPTIONS.map(([key, label]) => {
      const cfg = sections[key] || { visible: true, showInChips: true };
      const cnt = groupCounts.get(key) || 0;
      return `
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--border);font-size:0.85rem;">
          <div>
            <strong>${esc(label)}</strong>
            <span class="muted" style="font-size:0.78rem;">(${cnt})</span>
          </div>
          <div style="display:flex;gap:12px;align-items:center;">
            <label style="display:flex;gap:5px;align-items:center;margin:0;">
              <input type="checkbox" class="sec-chip-chk" data-sec-key="${esc(key)}" ${cfg.showInChips !== false ? "checked" : ""} />
              <span>Чипс</span>
            </label>
            <label style="display:flex;gap:5px;align-items:center;margin:0;">
              <input type="checkbox" class="sec-list-chk" data-sec-key="${esc(key)}" ${cfg.visible !== false ? "checked" : ""} />
              <span>Список</span>
            </label>
          </div>
        </div>
      `;
    }).join("");

    const maxTierPreview = Number(t1Val || t2Val || t3Val || 0);
    const previewCounter = maxTierPreview > 0 ? `0/${maxTierPreview}` : "0/1";

    host.innerHTML = `
      <div id="medal-editor-shell" class="card" style="margin-top:18px;border:1px solid var(--accent);background:var(--surface);">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <h3 style="margin:0;">${m ? `Редактор медали #${esc(m.code)}` : "Новая медаль"}</h3>
            <button type="button" class="btn btn-sm" id="me-add-new-btn">+ Добавить медаль</button>
            <select id="me-quick-pick" style="max-width:260px;margin:0;padding:5px 8px;font-size:0.84rem;">${quickSelectOpts}</select>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="subtab-btn btn-sm ${previewAsPlayer ? "active" : ""}" id="me-player-view-btn">
              ${previewAsPlayer ? "Вид: как игрок" : "Режим игрока"}
            </button>
            <span class="muted" style="font-size:0.82rem;">роль: ${esc(getUserRole() || "—")}</span>
          </div>
        </div>

        <div class="subtabs" style="margin:0 0 14px;">
          <button type="button" class="subtab-btn btn-sm ${activeTab === "medal" ? "active" : ""}" data-me-tab="medal">Медаль</button>
          <button type="button" class="subtab-btn btn-sm ${activeTab === "rules" ? "active" : ""}" data-me-tab="rules">Правила (${rules.length})</button>
          <button type="button" class="subtab-btn btn-sm ${activeTab === "sections" ? "active" : ""}" data-me-tab="sections">Разделы и архив</button>
        </div>

        <div id="me-toast" style="display:none;margin-bottom:12px;padding:8px 12px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--accent);font-size:0.86rem;"></div>

        <div style="${activeTab === "medal" ? "" : "display:none;"}">
          <div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(220px,1fr);gap:14px;align-items:start;">
            <form id="medal-edit-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;">
              <label>
                Код медали
                <input type="text" id="me-code" value="${esc(codeVal)}" ${m ? "readonly" : "required"} placeholder="например, 3301" />
              </label>
              <label>
                Название
                <input type="text" id="me-title" value="${esc(titleVal)}" required placeholder="Название медали" />
              </label>
              <label>
                Группа
                <select id="me-group">${groupOpts}</select>
              </label>

              <label style="grid-column:1 / -1;">
                Описание и условия
                <textarea id="me-desc" rows="2" placeholder="Краткое описание медали">${esc(descVal)}</textarea>
              </label>

              <div style="grid-column:1 / -1;display:grid;gap:8px;padding:10px;border-radius:12px;background:var(--surface-soft);border:1px solid var(--border);">
                <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
                  <img id="me-img-preview" src="${esc(imgVal)}" alt="" style="width:48px;height:48px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid var(--border);" onerror="this.style.opacity=0.3" />
                  <div style="flex:1 1 220px;display:grid;gap:6px;">
                    <label style="margin:0;">
                      Путь или ссылка на иконку
                      <input type="text" id="me-img" value="${esc(imgVal)}" placeholder="./medals/3301.png или https://..." />
                    </label>
                    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                      <input type="file" id="me-img-file" accept="image/*" style="max-width:240px;" />
                      <button type="button" class="subtab-btn btn-sm" id="me-upload-img-btn">Загрузить</button>
                      <button type="button" class="subtab-btn btn-sm" id="me-clear-img-btn">Удалить</button>
                      <span class="muted" id="me-upload-status" style="font-size:0.8rem;"></span>
                    </div>
                  </div>
                </div>
              </div>

              <label>
                Порог 3 степени
                <input type="number" step="any" id="me-t3" value="${esc(t3Val)}" />
              </label>
              <label>
                Порог 2 степени
                <input type="number" step="any" id="me-t2" value="${esc(t2Val)}" />
              </label>
              <label>
                Порог 1 степени
                <input type="number" step="any" id="me-t1" value="${esc(t1Val)}" />
              </label>

              <div id="me-tier-warning" style="display:none;grid-column:1 / -1;padding:7px 10px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--accent);color:var(--accent-dark);font-size:0.84rem;"></div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;grid-column:1 / -1;align-items:center;">
                <label style="margin:0;">
                  Режим начисления / отписи
                  <select id="me-accrual-mode">
                    <option value="commander" ${accrualVal === "commander" ? "selected" : ""}>Начисления командиром</option>
                    <option value="island_head" ${accrualVal === "island_head" ? "selected" : ""}>Начисления главой острова</option>
                    <option value="self_report" ${accrualVal === "self_report" ? "selected" : ""}>Самостоятельная отпись</option>
                    <option value="edit_only" ${accrualVal === "edit_only" ? "selected" : ""}>Оставить плашку для редактирования</option>
                  </select>
                </label>
                <label class="rule-row" style="margin:0;">
                  <input type="checkbox" id="me-req-no-prog" ${reqNoProg ? "checked" : ""} />
                  <span>Запрос без прогресса</span>
                </label>
              </div>

              <div style="display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;align-items:center;">
                <button type="submit" class="btn">${m ? "Сохранить медаль" : "Создать медаль"}</button>
                ${
                  m
                    ? isArchived
                      ? `<button type="button" class="subtab-btn" id="me-unarchive-btn">Вернуть из архива</button>`
                      : `<button type="button" class="subtab-btn" id="me-archive-btn">В архив</button>`
                    : ""
                }
                ${
                  m
                    ? `<button type="button" class="subtab-btn" id="me-delete" style="border-color:var(--accent);color:var(--accent-dark);">Удалить навсегда</button>`
                    : ""
                }
                ${m ? `<button type="button" class="subtab-btn" id="me-cancel">Сбросить</button>` : ""}
                <span class="muted" id="me-status" style="font-size:0.84rem;"></span>
              </div>
            </form>

            <div class="mini-card medal-card-clean" style="position:sticky;top:14px;">
              <div class="muted" style="font-size:0.76rem;">Предпросмотр карточки</div>
              <div>
                <img id="me-card-preview-img" class="medal-card-img" src="${esc(imgVal)}" alt="" onerror="this.src='./medals/3265.png'" />
                <div id="me-card-preview-title" class="medal-card-title">${esc(titleVal || "Название медали")}</div>
                <div id="me-card-preview-desc" class="medal-card-desc" style="white-space:pre-line;text-align:left;">${esc(descVal || "Краткое описание условий")}</div>
                <div id="me-card-preview-badge">
                  ${isArchived ? `<span class="medal-badge">Архив · не выдаётся</span>` : ""}
                </div>
              </div>
              <div>
                <div class="scale-bar"><div class="scale-fill" style="width:0%"></div></div>
                <div class="scale-meta-row">
                  <span id="me-card-preview-tier">${maxTierPreview > 0 ? "III · II · I ст." : "Нестепенная"}</span>
                  <span id="me-card-preview-counter" class="scale-counter">${esc(previewCounter)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div style="${activeTab === "rules" ? "" : "display:none;"}">
          ${
            m
              ? `
                <div style="display:grid;gap:10px;">
                  <strong>Правила отписи для #${esc(m.code)} ${esc(m.title || "")}</strong>
                  <div style="display:grid;gap:6px;">${rulesRows}</div>
                  <div style="display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:8px;align-items:end;">
                    <input type="text" id="mr-label" placeholder="Текст пункта требования" />
                    <input type="number" step="any" id="mr-points" placeholder="Баллы" />
                    <input type="text" id="mr-unit" placeholder="Ед. (шт.)" value="шт." />
                    <button type="button" class="subtab-btn" id="mr-add-btn">+ Правило</button>
                  </div>
                  <label class="rule-row" style="margin:0;width:fit-content;">
                    <input type="checkbox" id="mr-self" checked />
                    <span>Учитывать для самостоятельной отписи</span>
                  </label>
                  <div style="display:grid;gap:6px;padding:10px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--border);">
                    <label style="margin:0;">
                      Добавить несколько пунктов с новой строки (например: мышник / травник / мховник)
                      <textarea id="mr-bulk-lines" rows="3" placeholder="Мышник&#10;Травник&#10;Мховник"></textarea>
                    </label>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                      <button type="button" class="subtab-btn btn-sm" id="mr-bulk-add-btn">+ Добавить строки</button>
                      <button type="button" class="subtab-btn btn-sm" id="mr-split-desc-btn">Разбить описание медали на строки</button>
                    </div>
                  </div>
                </div>
              `
              : `<div class="muted" style="font-size:0.88rem;">Сначала выберите медаль в выпадающем списке сверху или кликните «Править» на карточке.</div>`
          }
        </div>

        <div style="${activeTab === "sections" ? "" : "display:none;"}">
          <div style="display:grid;gap:12px;">
            <div>
              <strong>Разделы каталога (чипсы сверху и блоки списка)</strong>
              <div id="sec-settings-list" style="margin-top:8px;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:6px;">
                ${sectionRows}
              </div>
            </div>
            <div style="padding-top:10px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
              <span class="muted" style="font-size:0.82rem;">В архиве (${archivedList.length}):</span>
              ${archivedChips}
            </div>
          </div>
        </div>
      </div>
    `;

    const toastEl = document.getElementById("me-toast");
    const showToast = (msg) => {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.style.display = "block";
    };

    const statusEl = document.getElementById("me-status");
    const imgInput = document.getElementById("me-img");
    const imgPreview = document.getElementById("me-img-preview");
    const uploadStatus = document.getElementById("me-upload-status");
    const tierWarn = document.getElementById("me-tier-warning");

    const syncLivePreview = () => {
      const title = document.getElementById("me-title")?.value?.trim() || "Название медали";
      const desc = document.getElementById("me-desc")?.value?.trim() || "Краткое описание условий";
      const img = document.getElementById("me-img")?.value?.trim() || "./medals/3265.png";
      const accrualModeLive = document.getElementById("me-accrual-mode")?.value || "commander";
      const selfChecked = accrualModeLive === "self_report";
      const t3 = parseNullableNum(document.getElementById("me-t3")?.value);
      const t2 = parseNullableNum(document.getElementById("me-t2")?.value);
      const t1 = parseNullableNum(document.getElementById("me-t1")?.value);

      if (imgPreview) {
        imgPreview.src = img;
        imgPreview.style.opacity = "1";
      }
      const pImg = document.getElementById("me-card-preview-img");
      const pTitle = document.getElementById("me-card-preview-title");
      const pDesc = document.getElementById("me-card-preview-desc");
      const pBadge = document.getElementById("me-card-preview-badge");
      const pTier = document.getElementById("me-card-preview-tier");
      const pCnt = document.getElementById("me-card-preview-counter");

      if (pImg) pImg.src = img;
      if (pTitle) pTitle.textContent = title;
      if (pDesc) pDesc.textContent = desc;
      if (pBadge) {
        pBadge.innerHTML = isArchived
          ? `<span class="medal-badge">Архив · не выдаётся</span>`
          : (!selfChecked ? `<span class="medal-badge">Ведёт командир / глава</span>` : "");
      }
      const maxT = Number(t1 || t2 || t3 || 0);
      if (pTier) pTier.textContent = maxT > 0 ? "III · II · I ст." : "Нестепенная";
      if (pCnt) pCnt.textContent = maxT > 0 ? `0/${maxT}` : "0/1";

      const warnMsg = validateTiers(t3, t2, t1);
      if (tierWarn) {
        tierWarn.textContent = warnMsg;
        tierWarn.style.display = warnMsg ? "block" : "none";
      }
    };

    document.getElementById("medal-edit-form")?.querySelectorAll("input, textarea, select").forEach((el) => {
      el.addEventListener("input", () => {
        isDirty = true;
        syncLivePreview();
      });
      el.addEventListener("change", () => {
        isDirty = true;
        syncLivePreview();
      });
    });

    host.querySelectorAll("[data-me-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-me-tab") || "medal";
        renderPanel();
      });
    });

    document.getElementById("me-player-view-btn")?.addEventListener("click", () => {
      previewAsPlayer = !previewAsPlayer;
      document.body.classList.toggle("portal-player-preview", previewAsPlayer);
      document.querySelectorAll("[data-edit-medal]").forEach((btn) => {
        btn.style.display = previewAsPlayer ? "none" : "";
      });
      renderPanel();
    });

    document.getElementById("me-quick-pick")?.addEventListener("change", (e) => {
      if (!confirmDiscardIfDirty()) return;
      const val = e.target.value;
      if (!val) return;
      editingCode = val;
      forceCreateMode = false;
      uploadedImagePath = "";
      isDirty = false;
      renderPanel();
    });

    document.getElementById("me-add-new-btn")?.addEventListener("click", () => {
      if (!confirmDiscardIfDirty()) return;
      editingCode = null;
      forceCreateMode = true;
      uploadedImagePath = "";
      isDirty = false;
      activeTab = "medal";
      renderPanel();
    });

    document.getElementById("me-upload-img-btn")?.addEventListener("click", async () => {
      const fileInput = document.getElementById("me-img-file");
      const file = fileInput?.files?.[0];
      if (!file) {
        if (uploadStatus) uploadStatus.textContent = "Сначала выбери файл.";
        return;
      }
      const codeForName = String(document.getElementById("me-code")?.value || codeVal || "medal").trim();
      const prevUrl = String(imgInput?.value || m?.image_path || "").trim();
      if (uploadStatus) uploadStatus.textContent = "Загрузка...";

      const res = await uploadMedalImage(file, codeForName, prevUrl);
      if (res.error) {
        if (uploadStatus) uploadStatus.textContent = `Ошибка: ${res.error.message}`;
        return;
      }

      uploadedImagePath = res.url;
      isDirty = true;
      if (imgInput) imgInput.value = res.url;
      syncLivePreview();
      if (uploadStatus) uploadStatus.textContent = `Загружено в ${res.bucket}`;
    });

    document.getElementById("me-clear-img-btn")?.addEventListener("click", async () => {
      const currentUrl = String(imgInput?.value || m?.image_path || "").trim();
      const loc = extractStorageLocation(currentUrl);
      if (loc) await removeStorageObject(loc);
      uploadedImagePath = "";
      isDirty = true;
      const fallback = codeVal ? `./medals/${codeVal}.png` : "";
      if (imgInput) imgInput.value = fallback;
      syncLivePreview();
      if (uploadStatus) uploadStatus.textContent = loc ? "Файл удалён из Storage." : "Ссылка сброшена.";
    });

    document.querySelectorAll("#sec-settings-list .sec-chip-chk, #sec-settings-list .sec-list-chk").forEach((chk) => {
      chk.addEventListener("change", async () => {
        const key = chk.getAttribute("data-sec-key");
        if (!key) return;
        const next = loadSectionSettings();
        if (!next[key]) next[key] = { visible: true, showInChips: true };
        if (chk.classList.contains("sec-chip-chk")) next[key].showInChips = chk.checked;
        if (chk.classList.contains("sec-list-chk")) next[key].visible = chk.checked;
        saveSectionSettings(next);
        await syncSectionSettingsToDb(next);
        showToast("Настройки разделов сохранены.");
      });
    });

    document.getElementById("medal-edit-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sb = window.portal?.supabase;
      if (!sb || !canEditMedals()) return;

      const t3 = parseNullableNum(document.getElementById("me-t3").value);
      const t2 = parseNullableNum(document.getElementById("me-t2").value);
      const t1 = parseNullableNum(document.getElementById("me-t1").value);
      const tierErr = validateTiers(t3, t2, t1);
      if (tierErr && !confirm(`${tierErr} Всё равно сохранить?`)) return;

      const code = String(document.getElementById("me-code").value || "").trim();
      const payload = {
        code,
        title: String(document.getElementById("me-title").value || "").trim(),
        description: String(document.getElementById("me-desc")?.value || "").trim(),
        group_key: document.getElementById("me-group").value,
        image_path: String(document.getElementById("me-img").value || "").trim() || `./medals/${code}.png`,
        tier_3: t3,
        tier_2: t2,
        tier_1: t1,
        accrual_mode: document.getElementById("me-accrual-mode")?.value || "commander",
        self_reportable: (document.getElementById("me-accrual-mode")?.value || "commander") === "self_report",
        requestable_without_progress: Boolean(document.getElementById("me-req-no-prog").checked)
      };

      if (statusEl) statusEl.textContent = "Сохранение...";

      const res = m
        ? await sb.from("medals").update(payload).eq("code", m.code)
        : await sb.from("medals").insert(payload);

      if (res.error && /accrual_mode/i.test(res.error.message)) {
        const fallbackPayload = { ...payload };
        delete fallbackPayload.accrual_mode;
        res = m
          ? await sb.from("medals").update(fallbackPayload).eq("code", m.code)
          : await sb.from("medals").insert(fallbackPayload);
      }
      if (res.error) {
        if (statusEl) statusEl.textContent = `Ошибка: ${res.error.message}`;
        showToast(`Ошибка сохранения: ${res.error.message}`);
        return;
      }

      editingCode = code;
      forceCreateMode = false;
      uploadedImagePath = "";
      isDirty = false;
      await refreshData();
      renderPanel();
      syncButtons();
      showToast(m ? `Медаль #${code} сохранена.` : `Медаль #${code} создана.`);
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-archive-btn")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      if (!confirm(`Перенести медаль #${m.code} в архив? Игроки перестанут видеть её в активных разделах.`)) return;
      const { error } = await archiveMedal(m, true);
      if (error) {
        showToast(`Ошибка архивации: ${error.message}`);
        return;
      }
      isDirty = false;
      await refreshData();
      renderPanel();
      syncButtons();
      showToast(`Медаль #${m.code} перенесена в архив.`);
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-unarchive-btn")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      const { error } = await archiveMedal(m, false);
      if (error) {
        showToast(`Ошибка возврата: ${error.message}`);
        return;
      }
      isDirty = false;
      await refreshData();
      renderPanel();
      syncButtons();
      showToast(`Медаль #${m.code} возвращена из архива.`);
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-cancel")?.addEventListener("click", () => {
      if (!confirmDiscardIfDirty()) return;
      editingCode = null;
      forceCreateMode = false;
      uploadedImagePath = "";
      isDirty = false;
      renderPanel();
    });

    document.getElementById("me-delete")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      if (!confirm(`Удалить медаль #${m.code} «${m.title || ""}» навсегда? Файл в Storage (если не локальный) тоже будет удалён.`)) return;
      const sb = window.portal?.supabase;
      if (!sb) return;
      const { error } = await sb.from("medals").delete().eq("code", m.code);
      if (error) {
        showToast(`Ошибка удаления: ${error.message}`);
        return;
      }
      const loc = extractStorageLocation(m.image_path);
      if (loc) await removeStorageObject(loc);
      editingCode = null;
      forceCreateMode = false;
      uploadedImagePath = "";
      isDirty = false;
      await refreshData();
      renderPanel();
      syncButtons();
      showToast(`Медаль #${m.code} удалена.`);
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    host.querySelectorAll("[data-pick-medal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!confirmDiscardIfDirty()) return;
        editingCode = btn.getAttribute("data-pick-medal");
        forceCreateMode = false;
        uploadedImagePath = "";
        isDirty = false;
        activeTab = "medal";
        renderPanel();
      });
    });

    const insertLinesAsRules = async (lines, points = 0, unit = "шт.", isSelf = true) => {
      if (!m || !canEditMedals()) return;
      const sb = window.portal?.supabase;
      if (!sb || !lines.length) return;
      const baseOrder = rules.length;
      const rows = lines.map((label, idx) => ({
        id: makeRuleId(m.code),
        medal_code: String(m.code),
        label,
        points,
        unit,
        is_self_report: isSelf,
        sort_order: baseOrder + idx + 1
      }));
      const { error } = await sb.from("medal_requirement_rules").insert(rows);
      if (error) {
        showToast(`Ошибка добавления строк: ${error.message}`);
        return;
      }
      await refreshData();
      renderPanel();
      showToast(`Добавлено пунктов: ${rows.length}`);
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    };

    document.getElementById("mr-bulk-add-btn")?.addEventListener("click", async () => {
      const raw = String(document.getElementById("mr-bulk-lines")?.value || "");
      const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) return;
      const points = Number(document.getElementById("mr-points")?.value || 0);
      const unit = String(document.getElementById("mr-unit")?.value || "шт.").trim() || "шт.";
      const isSelf = Boolean(document.getElementById("mr-self")?.checked);
      await insertLinesAsRules(lines, points, unit, isSelf);
    });

    document.getElementById("mr-split-desc-btn")?.addEventListener("click", async () => {
      const rawDesc = String(m?.description || "");
      const lines = rawDesc
        .replace(/\r\n/g, "\n")
        .split(/\n+|\s*[·•;]\s*|\s*\/\s*(?=[А-ЯЁA-Z])/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!lines.length) {
        showToast("В описании медали нет строк для разбивки.");
        return;
      }
      const isSelf = Boolean(document.getElementById("mr-self")?.checked);
      await insertLinesAsRules(lines, 0, "шт.", isSelf);
    });

    document.getElementById("mr-add-btn")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      const sb = window.portal?.supabase;
      const label = String(document.getElementById("mr-label")?.value || "").trim();
      if (!sb || !label) return;
      const points = Number(document.getElementById("mr-points")?.value || 0);
      const unit = String(document.getElementById("mr-unit")?.value || "шт.").trim() || "шт.";
      const isSelf = Boolean(document.getElementById("mr-self")?.checked);

      const { error } = await sb.from("medal_requirement_rules").insert({
        id: makeRuleId(m.code),
        medal_code: String(m.code),
        label,
        points,
        unit,
        is_self_report: isSelf,
        sort_order: rules.length + 1
      });
      if (error) {
        showToast(`Ошибка правила: ${error.message}`);
        return;
      }
      await refreshData();
      renderPanel();
      showToast("Правило добавлено.");
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    host.querySelectorAll("[data-save-rule-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sb = window.portal?.supabase;
        const ruleId = btn.getAttribute("data-save-rule-id");
        const row = host.querySelector(`[data-rule-row="${CSS.escape(ruleId)}"]`);
        if (!sb || !ruleId || !row || !canEditMedals()) return;

        const label = String(row.querySelector(".mr-edit-label")?.value || "").trim();
        const points = Number(row.querySelector(".mr-edit-points")?.value || 0);
        const unit = String(row.querySelector(".mr-edit-unit")?.value || "шт.").trim() || "шт.";
        const is_self_report = Boolean(row.querySelector(".mr-edit-self")?.checked);

        const { error } = await sb
          .from("medal_requirement_rules")
          .update({ label, points, unit, is_self_report })
          .eq("id", ruleId);

        if (error) {
          showToast(`Ошибка правила: ${error.message}`);
          return;
        }
        await refreshData();
        renderPanel();
        showToast("Правило обновлено.");
        document.dispatchEvent(new CustomEvent("portal:medals-updated"));
      });
    });

    host.querySelectorAll("[data-del-rule-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sb = window.portal?.supabase;
        const ruleId = btn.getAttribute("data-del-rule-id");
        if (!sb || !ruleId || !canEditMedals()) return;
        const { error } = await sb.from("medal_requirement_rules").delete().eq("id", ruleId);
        if (error) {
          showToast(`Ошибка: ${error.message}`);
          return;
        }
        await refreshData();
        renderPanel();
        showToast("Правило удалено.");
        document.dispatchEvent(new CustomEvent("portal:medals-updated"));
      });
    });
  }

  function syncButtons() {
    const canEdit = canEditMedals() && !previewAsPlayer;
    document.querySelectorAll("[data-edit-medal]").forEach((btn) => {
      btn.style.display = canEdit ? "" : "none";
    });
  }

  async function syncAll(force = false) {
    const active = canEditMedals();
    const stateKey = `${active}|${getUserRole()}|${forceCreateMode ? "new" : (editingCode ?? "")}|${medalsList.length}|${activeTab}|${previewAsPlayer}`;
    if (!force && stateKey === lastStateKey) {
      syncButtons();
      return;
    }
    lastStateKey = stateKey;

    if (active && !medalsList.length) {
      await refreshData();
    }
    renderPanel();
    syncButtons();
  }

  function bindOnce() {
    if (bound) return;
    bound = true;

    document.addEventListener("click", (e) => {
      const editBtn = e.target.closest("[data-edit-medal]");
      if (editBtn && canEditMedals()) {
        if (!confirmDiscardIfDirty()) return;
        editingCode = editBtn.getAttribute("data-edit-medal");
        forceCreateMode = false;
        uploadedImagePath = "";
        isDirty = false;
        activeTab = "medal";
        syncAll(true);
        document.getElementById("medal-editor-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      if (e.target.closest("#site-header button, #site-header a, [data-edit-toggle], #edit-mode-btn, .edit-mode-toggle")) {
        setTimeout(() => syncAll(true), 80);
      }
    });

    document.addEventListener("portal:edit-mode-change", () => {
      if (!canEditMedals()) {
        editingCode = null;
        forceCreateMode = false;
        uploadedImagePath = "";
        isDirty = false;
        previewAsPlayer = false;
      }
      syncAll(true);
    });

    setInterval(() => {
      syncAll(false);
    }, 500);
  }

  window.initMedalsEditor = async function initMedalsEditor(rows, rulesByMedal) {
    if (Array.isArray(rows)) medalsList = rows;
    if (rulesByMedal instanceof Map) rulesMap = rulesByMedal;
    await loadSectionSettingsFromDb();
    bindOnce();
    await syncAll(true);
  };

  window.syncMedalsEditorButtons = syncButtons;
  window.getMedalSectionSettings = loadSectionSettings;

  document.addEventListener("DOMContentLoaded", () => {
    loadSectionSettingsFromDb();
    bindOnce();
    setTimeout(() => syncAll(true), 400);
  });
})();
