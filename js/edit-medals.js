(function () {
  const STAFF_ROLES = new Set(["создатель"]);
  const SECTION_SETTINGS_KEY = "morskoe_medal_section_settings_v1";
  const STORAGE_BUCKET = "medals";

  const DEFAULT_SECTION_SETTINGS = {
    team_medals: { visible: true, showInChips: true },
    island_medals: { visible: true, showInChips: true },
    resource_medals: { visible: true, showInChips: true },
    req_step_medals: { visible: true, showInChips: true },
    non_degree: { visible: true, showInChips: true },
    squad_medals: { visible: true, showInChips: true },
    merit_medals: { visible: true, showInChips: true },
    event_medals: { visible: true, showInChips: true },
    archive_medals: { visible: true, showInChips: true }
  };

  const GROUP_LABELS = {
    team_medals: "Командные",
    island_medals: "Островные",
    resource_medals: "Ресурсы",
    req_step_medals: "Требования (степенные)",
    non_degree: "Нестепенные",
    squad_medals: "Отрядные",
    merit_medals: "За заслуги перед племенем",
    event_medals: "Ивенты",
    archive_medals: "Архив"
  };

  const GROUP_TO_DB = {
    team_medals: { category: "tiered", subcategory: "КОМАНДНЫЕ", is_tiered: true },
    island_medals: { category: "tiered", subcategory: "ОСТРОВНЫЕ", is_tiered: true },
    resource_medals: { category: "tiered", subcategory: "ЗА ДОБЫЧУ РЕСУРСОВ", is_tiered: true },
    req_step_medals: { category: "tiered", subcategory: "ЗА ВЫПОЛНЕНИЕ ТРЕБОВАНИЙ", is_tiered: true },
    non_degree: { category: "non_tiered", subcategory: "ЗА ВЫПОЛНЕНИЕ ТРЕБОВАНИЙ", is_tiered: false },
    squad_medals: { category: "non_tiered", subcategory: "ЗА РАБОТУ В ОТРЯДАХ ОСТРОВА ЮНОСТИ", is_tiered: false },
    merit_medals: { category: "non_tiered", subcategory: "ЗА ЗАСЛУГИ ПЕРЕД ПЛЕМЕНЕМ", is_tiered: false },
    event_medals: { category: "event", subcategory: "ПЛЕМЕННЫЕ ИВЕНТЫ", is_tiered: false },
    archive_medals: { category: "archive", subcategory: "НЕ ВЫДАЮТСЯ", is_tiered: false }
  };

  let medalsCache = [];
  let rulesByMedalCache = new Map();
  let editingCode = null;
  let pendingFile = null;
  let pendingPreviewUrl = null;
  let sectionSettings = loadSectionSettings();
  let editorSearchQuery = "";

  function inferGroupKey(row) {
    if (row?.group_key && GROUP_LABELS[row.group_key]) return row.group_key;
    const cat = String(row?.category || "").trim().toLowerCase();
    const sub = String(row?.subcategory || "").trim().toUpperCase();
    if (cat === "archive" || row?.is_archived) return "archive_medals";
    if (cat === "event") return "event_medals";
    if (sub.includes("КОМАНД")) return "team_medals";
    if (sub.includes("ОСТРОВ")) return "island_medals";
    if (sub.includes("РЕСУРС")) return "resource_medals";
    if (sub.includes("ОТРЯД")) return "squad_medals";
    if (sub.includes("ЗАСЛУГ")) return "merit_medals";
    if (cat === "tiered" || row?.is_tiered) return "req_step_medals";
    return "non_degree";
  }

  function isSelfReportAllowed(row) {
    if (!row || row.is_archived || inferGroupKey(row) === "archive_medals") return false;
    if (typeof row.self_report_enabled === "boolean") return row.self_report_enabled;
    const mode = String(row.accrual_mode || "").trim().toLowerCase();
    if (mode === "commander" || mode === "island_head" || mode === "edit_only") return false;
    return Boolean(row.self_reportable ?? true);
  }

  function normalizeMedal(row) {
    const imgs = Array.isArray(row?.imgs) && row.imgs.length
      ? row.imgs
      : (row?.image_path ? [row.image_path] : []);
    const enabled = isSelfReportAllowed(row);
    return {
      ...row,
      group_key: inferGroupKey(row),
      description: row?.description ?? row?.requirements_summary ?? row?.scoring_details ?? "",
      image_path: row?.image_path || imgs[0] || (row?.code ? `./medals/${row.code}.png` : ""),
      imgs,
      unique_entity_label: row?.unique_entity_label || "",
      unique_entity_target: row?.unique_entity_target != null ? Number(row.unique_entity_target) : 0,
      self_report_enabled: enabled,
      disabled_notice_title: row?.disabled_notice_title || "",
      disabled_notice_body: row?.disabled_notice_body || "",
      disabled_notice_btn: row?.disabled_notice_btn || ""
    };
  }

  window.normalizeMedalRecord = normalizeMedal;

  function loadSectionSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SECTION_SETTINGS_KEY) || "{}");
      const out = {};
      for (const [k, def] of Object.entries(DEFAULT_SECTION_SETTINGS)) {
        out[k] = {
          visible: raw?.[k]?.visible !== false,
          showInChips: raw?.[k]?.showInChips !== false
        };
      }
      return out;
    } catch (_) {
      return { ...DEFAULT_SECTION_SETTINGS };
    }
  }

  function saveSectionSettings(next) {
    sectionSettings = next;
    localStorage.setItem(SECTION_SETTINGS_KEY, JSON.stringify(sectionSettings));
    document.dispatchEvent(new CustomEvent("portal:sections-updated", { detail: sectionSettings }));
  }

  window.getMedalSectionSettings = () => sectionSettings;

  function canEditMedals() {
    const role = String(window.portal?.role || window.portal?.profile?.role || "").trim().toLowerCase();
    const rolesSet = window.STAFF_ROLES instanceof Set ? window.STAFF_ROLES : STAFF_ROLES;
    const isStaff = typeof window.isStaffRole === "function" ? window.isStaffRole(role) : rolesSet.has(role);
    return isStaff && typeof window.isEditMode === "function" && window.isEditMode();
  }

  function esc(v) {
    return typeof window.escapeHtml === "function"
      ? window.escapeHtml(v)
      : String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function getCopy() {
    return typeof window.getMedalUiCopy === "function" ? window.getMedalUiCopy() : {};
  }

  function revokePreview() {
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      pendingPreviewUrl = null;
    }
    pendingFile = null;
  }

  function setDisabledBoxVisibility(mode) {
    const box = document.getElementById("me-disabled-box");
    if (box) box.style.display = mode === "disabled" ? "block" : "none";
  }

  function ensureEditorModal() {
    let modal = document.getElementById("medal-editor-modal");
    if (modal) return modal;

    const copy = getCopy();
    modal = document.createElement("div");
    modal.className = "portal-modal";
    modal.id = "medal-editor-modal";
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = `
      <div class="portal-modal-card" style="width:min(700px,100%);">
        <div class="modal-head">
          <div>
            <div class="muted" style="font-size:0.85rem;">Редактор медали</div>
            <h3 id="me-modal-title" style="margin:2px 0 0;">Новая медаль</h3>
          </div>
          <button type="button" class="subtab-btn" id="me-modal-close">Закрыть</button>
        </div>
        <div class="muted" id="me-modal-status" style="margin-bottom:10px;"></div>

        <form id="me-form">
          <div class="grid-2">
            <div><label for="me-code">Код медали</label><input type="text" id="me-code" required placeholder="3256" /></div>
            <div><label for="me-title">Название</label><input type="text" id="me-title" required /></div>
            <div>
              <label for="me-group">Группа</label>
              <select id="me-group">
                ${Object.entries(GROUP_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="me-mode">Режим отписи</label>
              <select id="me-mode">
                <option value="enabled">Отпись доступна (игрок)</option>
                <option value="disabled">Недоступно (через ответственного)</option>
              </select>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
              <div><label for="me-t3">III ст.</label><input type="number" id="me-t3" /></div>
              <div><label for="me-t2">II ст.</label><input type="number" id="me-t2" /></div>
              <div><label for="me-t1">I ст.</label><input type="number" id="me-t1" /></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 90px;gap:8px;">
              <div><label for="me-uniq-label">Уникальная сущность</label><input type="text" id="me-uniq-label" placeholder="котят" /></div>
              <div><label for="me-uniq-target">Цель ID</label><input type="number" id="me-uniq-target" min="0" step="1" /></div>
            </div>
          </div>

          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 0;padding:10px;border:1px solid var(--border);border-radius:12px;background:var(--surface-soft);">
            <img id="me-img-preview" src="./medals/3265.png" alt="" style="width:64px;height:64px;object-fit:contain;border-radius:10px;background:var(--surface);padding:4px;" />
            <div style="flex:1 1 240px;display:grid;gap:6px;">
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <label class="subtab-btn btn-sm" style="margin:0;cursor:pointer;">
                  Загрузить файл
                  <input type="file" id="me-img-file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none;" />
                </label>
                <button type="button" class="subtab-btn btn-sm" id="me-img-reset">Сбросить</button>
              </div>
              <input type="text" id="me-img" placeholder="./medals/3256.png или URL" style="margin:0;" />
            </div>
          </div>

          <div id="me-disabled-box" style="display:none;margin:10px 0;padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-soft);">
            <div style="font-weight:700;margin-bottom:6px;">Окно при нажатии «Недоступно» (индивидуально для медали)</div>
            <div class="grid-2">
              <div><label for="me-dis-title">Заголовок</label><input type="text" id="me-dis-title" placeholder="${esc(copy.disabledTitle || "Отпись недоступна")}" /></div>
              <div><label for="me-dis-btn">Кнопка закрытия</label><input type="text" id="me-dis-btn" placeholder="${esc(copy.disabledBtn || "Понятно")}" /></div>
            </div>
            <label for="me-dis-body">Текст (например: данные подаёт командир)</label>
            <input type="text" id="me-dis-body" placeholder="${esc(copy.disabledBody || "Данные по этой медали подаёт командир.")}" />
          </div>

          <label for="me-desc">Описание / условия</label>
          <textarea id="me-desc" rows="2"></textarea>

          <div style="display:flex;justify-content:space-between;align-items:center;margin:10px 0 6px;">
            <label style="margin:0;">Требования (каждое с новой строки)</label>
            <button type="button" class="subtab-btn btn-sm" id="me-add-rule-btn">+ Добавить строку</button>
          </div>
          <div id="me-rules-rows" style="display:grid;gap:6px;margin-bottom:10px;"></div>

          <div style="display:flex;gap:14px;flex-wrap:wrap;margin:8px 0 14px;">
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;"><input type="checkbox" id="me-req-no-prog" style="width:auto;margin:0;" /><span>Запрос без прогресса</span></label>
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;"><input type="checkbox" id="me-archive" style="width:auto;margin:0;" /><span>Архив</span></label>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="submit" class="btn">Сохранить</button>
              <button type="button" class="subtab-btn" id="me-cancel-btn">Отмена</button>
            </div>
            <button type="button" class="subtab-btn" id="me-delete-btn" style="display:none;">Удалить / Архив</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("me-mode")?.addEventListener("change", (e) => {
      setDisabledBoxVisibility(e.target.value);
    });
    document.getElementById("me-modal-close")?.addEventListener("click", closeEditorModal);
    document.getElementById("me-cancel-btn")?.addEventListener("click", closeEditorModal);
    modal.addEventListener("click", (e) => { if (e.target === modal) closeEditorModal(); });

    document.getElementById("me-img-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        alert("Файл больше 2 МБ — выберите картинку поменьше.");
        e.target.value = "";
        return;
      }
      revokePreview();
      pendingFile = file;
      pendingPreviewUrl = URL.createObjectURL(file);
      const prev = document.getElementById("me-img-preview");
      if (prev) prev.src = pendingPreviewUrl;
    });

    document.getElementById("me-img-reset")?.addEventListener("click", () => {
      revokePreview();
      const inp = document.getElementById("me-img");
      const prev = document.getElementById("me-img-preview");
      const code = document.getElementById("me-code")?.value.trim() || "3265";
      const fallback = `./medals/${code}.png`;
      if (inp) inp.value = fallback;
      if (prev) prev.src = fallback;
    });

    document.getElementById("me-img")?.addEventListener("input", (e) => {
      if (pendingFile) return;
      const prev = document.getElementById("me-img-preview");
      if (prev) prev.src = e.target.value.trim() || "./medals/3265.png";
    });

    document.getElementById("me-add-rule-btn")?.addEventListener("click", () => {
      appendRuleRow({ label: "", points: 1, rule_type: "points", requires_target_id: false });
    });

    document.getElementById("me-form")?.addEventListener("submit", saveMedal);
    document.getElementById("me-delete-btn")?.addEventListener("click", deleteOrArchiveMedal);

    return modal;
  }

  function appendRuleRow(rule) {
    const box = document.getElementById("me-rules-rows");
    if (!box) return;
    const type = rule?.rule_type === "note" ? "note" : "points";
    const pts = type === "note" ? "" : (rule?.points_or_value ?? rule?.points ?? "");
    const reqId = Boolean(rule?.requires_target_id);

    const row = document.createElement("div");
    row.className = "rule-row";
    row.innerHTML = `
      <input type="text" class="me-r-label" placeholder="Текст требования" value="${esc(rule?.label || "")}" style="flex:2 1 180px;margin:0;" />
      <select class="me-r-type" style="width:110px;margin:0;">
        <option value="points" ${type === "points" ? "selected" : ""}>Баллы</option>
        <option value="note" ${type === "note" ? "selected" : ""}>Заметка</option>
      </select>
      <input type="text" class="me-r-pts" placeholder="1 или 2-5" value="${esc(pts)}" style="width:86px;margin:0;" />
      <label style="display:inline-flex;gap:4px;align-items:center;margin:0;font-size:0.82rem;">
        <input type="checkbox" class="me-r-id" ${reqId ? "checked" : ""} style="width:auto;margin:0;" />
        <span>ID</span>
      </label>
      <button type="button" class="subtab-btn btn-sm me-r-del">×</button>
    `;
    row.querySelector(".me-r-del")?.addEventListener("click", () => row.remove());
    box.appendChild(row);
  }

  function closeEditorModal() {
    editingCode = null;
    revokePreview();
    document.getElementById("medal-editor-modal")?.classList.remove("open");
  }

  function openEditorModal(medal) {
    if (!canEditMedals()) return;
    const modal = ensureEditorModal();
    revokePreview();

    const m = medal ? normalizeMedal(medal) : null;
    editingCode = m?.code ? String(m.code) : null;

    document.getElementById("me-modal-title").textContent = editingCode
      ? `Редактировать медаль #${editingCode}`
      : "Новая медаль";
    document.getElementById("me-modal-status").textContent = "";

    const codeInp = document.getElementById("me-code");
    codeInp.value = m?.code ? String(m.code) : "";
    codeInp.readOnly = Boolean(editingCode);

    document.getElementById("me-title").value = m?.title || "";
    document.getElementById("me-group").value = m?.group_key || "non_degree";
    const modeVal = isSelfReportAllowed(m) ? "enabled" : "disabled";
    document.getElementById("me-mode").value = modeVal;
    setDisabledBoxVisibility(modeVal);

    document.getElementById("me-t3").value = m?.tier_3 ?? "";
    document.getElementById("me-t2").value = m?.tier_2 ?? "";
    document.getElementById("me-t1").value = m?.tier_1 ?? "";
    document.getElementById("me-uniq-label").value = m?.unique_entity_label || "";
    document.getElementById("me-uniq-target").value = m?.unique_entity_target || "";

    const imgVal = m?.image_path || (m?.code ? `./medals/${m.code}.png` : "./medals/3265.png");
    document.getElementById("me-img").value = imgVal;
    const prev = document.getElementById("me-img-preview");
    if (prev) prev.src = imgVal;

    document.getElementById("me-dis-title").value = m?.disabled_notice_title || "";
    document.getElementById("me-dis-body").value = m?.disabled_notice_body || "";
    document.getElementById("me-dis-btn").value = m?.disabled_notice_btn || "";

    document.getElementById("me-desc").value = m?.description || "";
    document.getElementById("me-req-no-prog").checked = Boolean(m?.requestable_without_progress);
    document.getElementById("me-archive").checked = Boolean(m?.is_archived);

    const rulesBox = document.getElementById("me-rules-rows");
    rulesBox.innerHTML = "";
    const existingRules = editingCode ? (rulesByMedalCache.get(editingCode) || []) : [];
    existingRules.forEach(appendRuleRow);

    const delBtn = document.getElementById("me-delete-btn");
    if (delBtn) delBtn.style.display = editingCode ? "" : "none";

    modal.classList.add("open");
  }

  function collectRules(code, selfEnabled) {
    const rows = [...document.querySelectorAll("#me-rules-rows .rule-row")];
    return rows.map((row, idx) => {
      const label = row.querySelector(".me-r-label")?.value.trim() || "";
      const type = row.querySelector(".me-r-type")?.value === "note" ? "note" : "points";
      const rawPts = row.querySelector(".me-r-pts")?.value.trim() || "";
      const reqId = Boolean(row.querySelector(".me-r-id")?.checked);
      if (!label) return null;

      const rangeMatch = rawPts.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
      const isRange = Boolean(rangeMatch);
      const minVal = type === "note" ? null : (rangeMatch ? Number(rangeMatch[1]) : Number(rawPts));
      const maxVal = type === "note" ? null : (rangeMatch ? Number(rangeMatch[2]) : Number(rawPts));
      const points = type === "note" || !Number.isFinite(minVal) ? null : minVal;

      return {
        medal_code: code,
        sort_order: idx + 1,
        label,
        points,
        accrual_mode: selfEnabled ? "self_report" : "commander",
        rule_type: type,
        points_or_value: type === "note" ? null : (rawPts || String(points ?? "")),
        is_self_report: selfEnabled,
        points_min: Number.isFinite(minVal) ? minVal : null,
        points_max: Number.isFinite(maxVal) ? maxVal : null,
        is_range: isRange,
        requires_target_id: reqId
      };
    }).filter(Boolean);
  }

  async function uploadMedalImage(sb, code) {
    if (!pendingFile) return document.getElementById("me-img")?.value.trim() || `./medals/${code}.png`;
    const ext = (pendingFile.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${code}_${Date.now()}.${ext || "png"}`;
    const { error } = await sb.storage.from(STORAGE_BUCKET).upload(path, pendingFile, { upsert: true });
    if (error) throw new Error(`Загрузка картинки: ${error.message}`);
    const { data } = sb.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    return data?.publicUrl || `./medals/${code}.png`;
  }

  function parseNumOrNull(id) {
    const raw = document.getElementById(id)?.value;
    if (raw === "" || raw == null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  async function saveMedal(e) {
    e.preventDefault();
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("me-modal-status");
    if (!sb) {
      if (statusEl) statusEl.textContent = "Нет подключения к базе данных.";
      return;
    }

    const code = String(document.getElementById("me-code").value || "").trim();
    const title = String(document.getElementById("me-title").value || "").trim();
    if (!code || !title) {
      if (statusEl) statusEl.textContent = "Укажите код и название медали.";
      return;
    }

    if (!editingCode && medalsCache.some((x) => String(x.code) === code)) {
      if (statusEl) statusEl.textContent = `Медаль с кодом #${code} уже существует.`;
      return;
    }

    try {
      if (statusEl) statusEl.textContent = "Сохраняем...";
      const imgPath = await uploadMedalImage(sb, code);
      const groupKey = document.getElementById("me-group").value;
      const selfEnabled = document.getElementById("me-mode").value === "enabled";
      const isArchived = Boolean(document.getElementById("me-archive").checked);
      const desc = document.getElementById("me-desc").value.trim() || null;
      const t3 = parseNumOrNull("me-t3");
      const t2 = parseNumOrNull("me-t2");
      const t1 = parseNumOrNull("me-t1");
      const uniqLabel = document.getElementById("me-uniq-label")?.value.trim() || null;
      const uniqTarget = parseNumOrNull("me-uniq-target") || 0;
      const rules = collectRules(code, selfEnabled);
      const groupMeta = GROUP_TO_DB[groupKey] || { category: "non_tiered", subcategory: null, is_tiered: false };

      const payload = {
        code,
        title,
        category: isArchived ? "archive" : groupMeta.category,
        subcategory: isArchived ? "НЕ ВЫДАЮТСЯ" : groupMeta.subcategory,
        accrual_mode: selfEnabled ? "self_report" : "commander",
        self_report_enabled: selfEnabled,
        disabled_notice_title: document.getElementById("me-dis-title")?.value.trim() || null,
        disabled_notice_body: document.getElementById("me-dis-body")?.value.trim() || null,
        disabled_notice_btn: document.getElementById("me-dis-btn")?.value.trim() || null,
        is_tiered: Boolean(groupMeta.is_tiered || t1 != null || t2 != null || t3 != null),
        tier_3: t3,
        tier_2: t2,
        tier_1: t1,
        is_archived: isArchived,
        image_path: imgPath,
        imgs: [imgPath],
        requirements_summary: desc,
        rules_count: rules.length,
        unique_entity_label: uniqLabel,
        unique_entity_target: uniqTarget
      };

      let { error } = await sb.from("medals").upsert(payload, { onConflict: "code" });
      if (error && /column/i.test(error.message)) {
        const {
          self_report_enabled,
          disabled_notice_title,
          disabled_notice_body,
          disabled_notice_btn,
          unique_entity_label,
          unique_entity_target,
          ...fallback
        } = payload;
        ({ error } = await sb.from("medals").upsert(fallback, { onConflict: "code" }));
      }
      if (error) throw new Error(error.message);

      if (rules.length) {
        const { error: rErr } = await sb.from("medal_requirement_rules").insert(rules);
        if (rErr) throw new Error(`Правила не сохранены: ${rErr.message}`);
        const insertedIds = new Set((rules || []).map((r) => r.sort_order));
        const { data: oldRows } = await sb
          .from("medal_requirement_rules")
          .select("id,sort_order")
          .eq("medal_code", code);
        const staleIds = (oldRows || [])
          .filter((r) => !insertedIds.has(r.sort_order))
          .map((r) => r.id);
        if (staleIds.length) {
          await sb.from("medal_requirement_rules").delete().in("id", staleIds);
        }
      } else {
        const { error: dErr } = await sb.from("medal_requirement_rules").delete().eq("medal_code", code);
        if (dErr) throw new Error(`Очистка правил: ${dErr.message}`);
      }

      rulesByMedalCache.set(code, rules);
      closeEditorModal();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    } catch (err) {
      if (statusEl) statusEl.textContent = `Ошибка: ${err?.message || err}`;
    }
  }

  async function deleteOrArchiveMedal() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("me-modal-status");
    if (!sb || !editingCode) return;

    const { count: ownedCount } = await sb
      .from("user_medals")
      .select("id", { count: "exact", head: true })
      .eq("medal_code", editingCode);

    if ((ownedCount || 0) > 0) {
      const { error } = await sb
        .from("medals")
        .update({ is_archived: true, category: "archive", subcategory: "НЕ ВЫДАЮТСЯ", self_report_enabled: false })
        .eq("code", editingCode);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка архивации: ${error.message}`;
        return;
      }
      closeEditorModal();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
      return;
    }

    const typed = prompt(`Медаль #${editingCode} не выдана игрокам. Введите её код для полного удаления (или оставьте пустым для архива):`);
    if (typed === null) return;
    if (typed.trim() !== editingCode) {
      await sb.from("medals").update({ is_archived: true, category: "archive" }).eq("code", editingCode);
      closeEditorModal();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
      return;
    }

    await sb.from("medal_requirement_rules").delete().eq("medal_code", editingCode);
    const { error } = await sb.from("medals").delete().eq("code", editingCode);
    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
      return;
    }
    rulesByMedalCache.delete(editingCode);
    closeEditorModal();
    document.dispatchEvent(new CustomEvent("portal:medals-updated"));
  }

  function ensurePanel() {
    let panel = document.getElementById("medal-editor-panel");
    if (!panel) return null;
    if (!panel.dataset.built) {
      const copy = getCopy();
      panel.className = "card";
      panel.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">
          <h3 style="margin:0;">Управление разделами и текстами окон</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="me-new-btn">+ Новая медаль</button>
            <button type="button" class="subtab-btn btn-sm" id="me-copy-toggle-btn">Тексты окон</button>
            <button type="button" class="subtab-btn btn-sm" id="me-reload-btn">Обновить</button>
          </div>
        </div>
        <p class="muted" id="me-status" style="margin:8px 0 12px;"></p>

        <form id="me-copy-form" style="display:none;margin-bottom:14px;padding:14px;border:1px solid var(--border);border-radius:14px;background:var(--surface-soft);">
          <div class="grid-2">
            <div><label>Кнопка «Отписать»</label><input id="cp-reportBtn" value="${esc(copy.reportBtn || "")}" /></div>
            <div><label>Кнопка «Недоступно»</label><input id="cp-disabledReportBtn" value="${esc(copy.disabledReportBtn || "")}" /></div>
            <div><label>Кнопка «Запросить»</label><input id="cp-requestBtn" value="${esc(copy.requestBtn || "")}" /></div>
            <div><label>Заголовок окна «Недоступно»</label><input id="cp-disabledTitle" value="${esc(copy.disabledTitle || "")}" /></div>
            <div><label>Текст окна «Недоступно»</label><input id="cp-disabledBody" value="${esc(copy.disabledBody || "")}" /></div>
            <div><label>Кнопка окна «Недоступно»</label><input id="cp-disabledBtn" value="${esc(copy.disabledBtn || "")}" /></div>
            <div><label>Заголовок готовой заявки</label><input id="cp-requestReadyTitle" value="${esc(copy.requestReadyTitle || "")}" /></div>
            <div><label>Текст готовой заявки</label><input id="cp-requestReadyLead" value="${esc(copy.requestReadyLead || "")}" /></div>
            <div><label>Заголовок «не выполнено»</label><input id="cp-notReadyTitle" value="${esc(copy.notReadyTitle || "")}" /></div>
            <div><label>Текст «не выполнено»</label><input id="cp-notReadyLead" value="${esc(copy.notReadyLead || "")}" /></div>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px;">
            <button type="submit" class="btn btn-sm">Сохранить тексты</button>
            <button type="button" class="subtab-btn btn-sm" id="cp-reset-btn">Сбросить</button>
          </div>
        </form>

        <div id="me-sections-box" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-bottom:14px;"></div>
        <div style="margin-bottom:8px;">
          <input type="search" id="me-search" placeholder="Поиск медали по коду или названию..." value="${esc(editorSearchQuery)}" style="max-width:360px;margin:0;" />
        </div>
        <div id="me-list" style="display:grid;gap:6px;max-height:240px;overflow:auto;"></div>
      `;
      panel.dataset.built = "1";

      document.getElementById("me-new-btn")?.addEventListener("click", () => openEditorModal(null));
      document.getElementById("me-reload-btn")?.addEventListener("click", () => {
        document.dispatchEvent(new CustomEvent("portal:medals-updated"));
      });
      document.getElementById("me-search")?.addEventListener("input", (e) => {
        editorSearchQuery = e.target.value.trim().toLowerCase();
        renderEditorList();
      });
      document.getElementById("me-copy-toggle-btn")?.addEventListener("click", () => {
        const f = document.getElementById("me-copy-form");
        if (f) f.style.display = f.style.display === "none" ? "block" : "none";
      });
      document.getElementById("me-copy-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const next = {};
        e.currentTarget.querySelectorAll("[id^='cp-']").forEach((inp) => {
          next[inp.id.replace("cp-", "")] = inp.value;
        });
        window.saveMedalUiCopy?.(next);
        const st = document.getElementById("me-status");
        if (st) st.textContent = "Тексты окон сохранены.";
      });
      document.getElementById("cp-reset-btn")?.addEventListener("click", () => {
        const def = window.resetMedalUiCopy?.() || {};
        Object.entries(def).forEach(([k, v]) => {
          const el = document.getElementById(`cp-${k}`);
          if (el) el.value = v;
        });
      });
    }
    return panel;
  }

  function renderSectionControls() {
    const box = document.getElementById("me-sections-box");
    if (!box) return;
    box.innerHTML = Object.entries(GROUP_LABELS).map(([key, label]) => {
      const cfg = sectionSettings[key] || { visible: true, showInChips: true };
      return `
        <div class="mini-card" style="padding:10px;">
          <div style="font-weight:700;margin-bottom:6px;">${esc(label)}</div>
          <label style="display:flex;gap:6px;align-items:center;font-weight:normal;margin:0 0 4px;">
            <input type="checkbox" class="sec-vis" data-key="${key}" ${cfg.visible ? "checked" : ""} style="width:auto;margin:0;" />
            <span>Показывать раздел</span>
          </label>
          <label style="display:flex;gap:6px;align-items:center;font-weight:normal;margin:0;">
            <input type="checkbox" class="sec-chip" data-key="${key}" ${cfg.showInChips ? "checked" : ""} style="width:auto;margin:0;" />
            <span>Кнопка в фильтре</span>
          </label>
        </div>
      `;
    }).join("");

    box.querySelectorAll(".sec-vis, .sec-chip").forEach((inp) => {
      inp.addEventListener("change", () => {
        const next = { ...sectionSettings };
        box.querySelectorAll(".sec-vis").forEach((v) => {
          const k = v.dataset.key;
          const c = box.querySelector(`.sec-chip[data-key="${k}"]`);
          next[k] = { visible: v.checked, showInChips: c ? c.checked : true };
        });
        saveSectionSettings(next);
      });
    });
  }

  function renderEditorList() {
    const list = document.getElementById("me-list");
    if (!list) return;
    const filtered = editorSearchQuery
      ? medalsCache.filter((raw) => {
          const m = normalizeMedal(raw);
          return String(m.code || "").toLowerCase().includes(editorSearchQuery)
            || String(m.title || "").toLowerCase().includes(editorSearchQuery);
        })
      : medalsCache;

    if (!filtered.length) {
      list.innerHTML = `<div class="muted">Ничего не найдено.</div>`;
      return;
    }

    list.innerHTML = filtered.map((raw) => {
      const m = normalizeMedal(raw);
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;background:var(--surface);">
          <div><strong>#${esc(m.code)}</strong> — ${esc(m.title)}</div>
          <button type="button" class="subtab-btn btn-sm" data-me-edit="${esc(m.code)}">✎</button>
        </div>
      `;
    }).join("");

    list.querySelectorAll("[data-me-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = medalsCache.find((x) => String(x.code) === String(btn.dataset.meEdit));
        if (m) openEditorModal(m);
      });
    });
  }

  function syncMedalsEditorButtons() {
    const allowed = canEditMedals();
    const panel = document.getElementById("medal-editor-panel");
    if (panel) panel.style.display = allowed ? "" : "none";

    document.querySelectorAll("[data-edit-medal]").forEach((btn) => {
      btn.style.display = allowed ? "" : "none";
      btn.textContent = "✎";
      if (allowed && !btn.dataset.boundMedalEdit) {
        btn.dataset.boundMedalEdit = "1";
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const code = String(btn.dataset.editMedal);
          const m = medalsCache.find((x) => String(x.code) === code) || null;
          openEditorModal(m);
        });
      }
    });
  }

  async function initMedalsEditor(medals, rulesByMedal) {
    if (Array.isArray(medals)) medalsCache = medals.map(normalizeMedal);
    if (rulesByMedal instanceof Map) rulesByMedalCache = rulesByMedal;

    const panel = ensurePanel();
    const allowed = canEditMedals();
    if (panel) panel.style.display = allowed ? "" : "none";

    if (allowed) {
      renderSectionControls();
      renderEditorList();
    }
    syncMedalsEditorButtons();
  }

  window.initMedalsEditor = initMedalsEditor;
  window.syncMedalsEditorButtons = syncMedalsEditorButtons;

  document.addEventListener("portal:edit-mode-change", () => {
    initMedalsEditor(medalsCache, rulesByMedalCache);
  });
})();
