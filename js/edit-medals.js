(function () {
  const STAFF_ROLES = new Set(["создатель"]);
  const SECTION_SETTINGS_KEY = "morskoe_medal_section_settings_v1";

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
  let sectionSettings = loadSectionSettings();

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

  function normalizeMedal(row) {
    const imgs = Array.isArray(row?.imgs) && row.imgs.length
      ? row.imgs
      : (row?.image_path ? [row.image_path] : []);
    return {
      ...row,
      group_key: inferGroupKey(row),
      description: row?.description ?? row?.requirements_summary ?? row?.scoring_details ?? "",
      image_path: row?.image_path || imgs[0] || (row?.code ? `./medals/${row.code}.png` : ""),
      imgs,
      unique_entity_label: row?.unique_entity_label || "",
      unique_entity_target: row?.unique_entity_target != null ? Number(row.unique_entity_target) : 0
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

  function ensurePanel() {
    let panel = document.getElementById("medal-editor-panel");
    if (!panel) {
      const main = document.querySelector("main");
      if (!main) return null;
      panel = document.createElement("section");
      panel.id = "medal-editor-panel";
      main.appendChild(panel);
    }

    if (!panel.dataset.built) {
      const copy = getCopy();
      panel.className = "card";
      panel.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">
          <h3 style="margin:0;">Редактор медалей, разделов и текстов окон</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="me-new-btn">+ Новая медаль</button>
            <button type="button" class="subtab-btn btn-sm" id="me-copy-toggle-btn">Тексты окон</button>
            <button type="button" class="subtab-btn btn-sm" id="me-reload-btn">Обновить</button>
          </div>
        </div>
        <p class="muted" id="me-status" style="margin:8px 0 12px;"></p>

        <form id="me-copy-form" style="display:none;margin-bottom:16px;padding:14px;border:1px solid var(--border);border-radius:14px;background:var(--surface-soft);">
          <h4 style="margin:0 0 10px;">Надписи в модальных окнах и кнопках</h4>
          <div class="grid-2">
            <div><label>Заголовок отписи</label><input id="cp-reportTitlePrefix" value="${esc(copy.reportTitlePrefix || "")}" /></div>
            <div><label>Подсказка над правилами</label><input id="cp-reportRulesHint" value="${esc(copy.reportRulesHint || "")}" /></div>
            <div><label>Подпись комментария</label><input id="cp-reportCommentLabel" value="${esc(copy.reportCommentLabel || "")}" /></div>
            <div><label>Плейсхолдер комментария</label><input id="cp-reportCommentPlaceholder" value="${esc(copy.reportCommentPlaceholder || "")}" /></div>
            <div><label>Кнопка «Отписать»</label><input id="cp-reportBtn" value="${esc(copy.reportBtn || "")}" /></div>
            <div><label>Кнопка «Запросить»</label><input id="cp-requestBtn" value="${esc(copy.requestBtn || "")}" /></div>
            <div><label>Заголовок готовой заявки</label><input id="cp-requestReadyTitle" value="${esc(copy.requestReadyTitle || "")}" /></div>
            <div><label>Текст готовой заявки</label><input id="cp-requestReadyLead" value="${esc(copy.requestReadyLead || "")}" /></div>
            <div><label>Заголовок «не выполнено»</label><input id="cp-notReadyTitle" value="${esc(copy.notReadyTitle || "")}" /></div>
            <div><label>Текст «не выполнено»</label><input id="cp-notReadyLead" value="${esc(copy.notReadyLead || "")}" /></div>
            <div><label>Подпись счётчика уникальных ID</label><input id="cp-uniqueCounterLabel" value="${esc(copy.uniqueCounterLabel || "")}" /></div>
            <div><label>Сообщение о дубле ID</label><input id="cp-uniqueDuplicateMsg" value="${esc(copy.uniqueDuplicateMsg || "")}" /></div>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-sm">Сохранить тексты</button>
            <button type="button" class="subtab-btn btn-sm" id="cp-reset-btn">Сбросить</button>
          </div>
        </form>

        <form id="me-form" style="display:none;margin-bottom:16px;padding:14px;border:1px solid var(--border);border-radius:14px;background:var(--surface-soft);">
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
              <label for="me-mode">Режим начисления</label>
              <select id="me-mode">
                <option value="self_report">Самоотпись</option>
                <option value="commander">Командир</option>
                <option value="island_head">Глава острова</option>
                <option value="edit_only">Ручная правка</option>
              </select>
            </div>
            <div><label for="me-img">Путь к иконке</label><input type="text" id="me-img" placeholder="./medals/3256.png" /></div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
              <div><label for="me-t3">III ст.</label><input type="number" id="me-t3" /></div>
              <div><label for="me-t2">II ст.</label><input type="number" id="me-t2" /></div>
              <div><label for="me-t1">I ст.</label><input type="number" id="me-t1" /></div>
            </div>
            <div><label for="me-uniq-label">Уникальная сущность (напр. котят)</label><input type="text" id="me-uniq-label" placeholder="котят" /></div>
            <div><label for="me-uniq-target">Нужно уникальных ID</label><input type="number" id="me-uniq-target" min="0" step="1" placeholder="5" /></div>
          </div>
          <label for="me-desc">Описание / условия</label>
          <textarea id="me-desc" rows="2"></textarea>
          <label for="me-rules-text">Правила (строка: текст | баллы или 2-8 | points/note | нуженид:0/1)</label>
          <textarea id="me-rules-text" rows="4" placeholder="Присмотр за котом | 2 | points | 1&#10;Примечание | | note | 0"></textarea>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin:10px 0 12px;">
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;"><input type="checkbox" id="me-self" style="width:auto;margin:0;" /><span>Разрешить самоотпись</span></label>
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;"><input type="checkbox" id="me-req-no-prog" style="width:auto;margin:0;" /><span>Запрос без прогресса</span></label>
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;"><input type="checkbox" id="me-archive" style="width:auto;margin:0;" /><span>Архив</span></label>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn">Сохранить медаль</button>
            <button type="button" class="subtab-btn" id="me-cancel-btn">Отмена</button>
            <button type="button" class="subtab-btn" id="me-delete-btn" style="display:none;">Удалить медаль</button>
          </div>
        </form>

        <div id="me-sections-box" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-bottom:14px;"></div>
        <div id="me-list" style="display:grid;gap:6px;max-height:280px;overflow:auto;"></div>
      `;
      panel.dataset.built = "1";

      document.getElementById("me-new-btn")?.addEventListener("click", () => openForm(null));
      document.getElementById("me-reload-btn")?.addEventListener("click", () => {
        document.dispatchEvent(new CustomEvent("portal:medals-updated"));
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
        if (st) st.textContent = "Тексты модальных окон сохранены.";
      });
      document.getElementById("cp-reset-btn")?.addEventListener("click", () => {
        const def = window.resetMedalUiCopy?.() || {};
        Object.entries(def).forEach(([k, v]) => {
          const el = document.getElementById(`cp-${k}`);
          if (el) el.value = v;
        });
      });
      document.getElementById("me-cancel-btn")?.addEventListener("click", closeForm);
      document.getElementById("me-delete-btn")?.addEventListener("click", deleteMedal);
      document.getElementById("me-form")?.addEventListener("submit", saveMedal);
    }

    return panel;
  }

  function closeForm() {
    editingCode = null;
    const form = document.getElementById("me-form");
    if (form) form.style.display = "none";
  }

  function rulesToText(rules) {
    return (rules || [])
      .slice()
      .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
      .map((r) => {
        const type = r.rule_type === "note" ? "note" : "points";
        const pts = type === "note" ? "" : (r.points_or_value ?? r.points ?? "");
        const reqId = r.requires_target_id ? "1" : "0";
        return `${r.label || ""} | ${pts} | ${type} | ${reqId}`;
      })
      .join("\n");
  }

  function parseRulesText(code, accrualMode, text) {
    const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.map((line, idx) => {
      const [rawLabel, rawPts, rawType, rawReqId] = line.split("|").map((s) => (s ?? "").trim());
      const ruleType = rawType === "note" || rawPts === "" ? "note" : "points";
      const rangeMatch = rawPts.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
      const isRange = Boolean(rangeMatch);
      const minVal = ruleType === "note" ? null : (rangeMatch ? Number(rangeMatch[1]) : Number(rawPts));
      const maxVal = ruleType === "note" ? null : (rangeMatch ? Number(rangeMatch[2]) : Number(rawPts));
      const points = ruleType === "note" || !Number.isFinite(minVal) ? null : minVal;
      return {
        medal_code: code,
        sort_order: idx + 1,
        label: rawLabel,
        points,
        accrual_mode: accrualMode,
        rule_type: ruleType,
        points_or_value: ruleType === "note" ? null : (rawPts || String(points ?? "")),
        is_self_report: accrualMode === "self_report",
        points_min: Number.isFinite(minVal) ? minVal : null,
        points_max: Number.isFinite(maxVal) ? maxVal : null,
        is_range: isRange,
        requires_target_id: rawReqId === "1" || /^true$/i.test(rawReqId)
      };
    });
  }

  function openForm(medal) {
    const form = document.getElementById("me-form");
    if (!form) return;
    const m = medal ? normalizeMedal(medal) : null;
    editingCode = m?.code ? String(m.code) : null;

    const codeInp = document.getElementById("me-code");
    codeInp.value = m?.code ? String(m.code) : "";
    codeInp.readOnly = Boolean(editingCode);

    document.getElementById("me-title").value = m?.title || "";
    document.getElementById("me-group").value = m?.group_key || "non_degree";
    document.getElementById("me-mode").value = m?.accrual_mode || (m?.self_reportable ? "self_report" : "commander");
    document.getElementById("me-img").value = m?.image_path || (m?.code ? `./medals/${m.code}.png` : "");
    document.getElementById("me-t3").value = m?.tier_3 ?? "";
    document.getElementById("me-t2").value = m?.tier_2 ?? "";
    document.getElementById("me-t1").value = m?.tier_1 ?? "";
    document.getElementById("me-uniq-label").value = m?.unique_entity_label || "";
    document.getElementById("me-uniq-target").value = m?.unique_entity_target || "";
    document.getElementById("me-desc").value = m?.description || "";
    document.getElementById("me-rules-text").value = rulesToText(
      editingCode ? rulesByMedalCache.get(editingCode) || [] : []
    );
    document.getElementById("me-self").checked = Boolean(m?.self_reportable || m?.accrual_mode === "self_report");
    document.getElementById("me-req-no-prog").checked = Boolean(m?.requestable_without_progress);
    document.getElementById("me-archive").checked = Boolean(m?.is_archived);

    const delBtn = document.getElementById("me-delete-btn");
    if (delBtn) delBtn.style.display = editingCode ? "" : "none";

    form.style.display = "block";
    document.getElementById("me-title")?.focus();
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
    const statusEl = document.getElementById("me-status");
    if (!sb) return;

    const code = String(document.getElementById("me-code").value || "").trim();
    const title = String(document.getElementById("me-title").value || "").trim();
    if (!code || !title) {
      if (statusEl) statusEl.textContent = "Укажите код и название медали.";
      return;
    }

    const groupKey = document.getElementById("me-group").value;
    const accrualMode = document.getElementById("me-mode").value;
    const isArchived = Boolean(document.getElementById("me-archive").checked);
    const imgPath = document.getElementById("me-img").value.trim() || `./medals/${code}.png`;
    const desc = document.getElementById("me-desc").value.trim() || null;
    const t3 = parseNumOrNull("me-t3");
    const t2 = parseNumOrNull("me-t2");
    const t1 = parseNumOrNull("me-t1");
    const uniqLabel = document.getElementById("me-uniq-label")?.value.trim() || null;
    const uniqTarget = parseNumOrNull("me-uniq-target") || 0;
    const rules = parseRulesText(code, accrualMode, document.getElementById("me-rules-text")?.value || "");
    const groupMeta = GROUP_TO_DB[groupKey] || { category: "non_tiered", subcategory: null, is_tiered: false };

    const dbPayload = {
      code,
      title,
      category: isArchived ? "archive" : groupMeta.category,
      subcategory: isArchived ? "НЕ ВЫДАЮТСЯ" : groupMeta.subcategory,
      accrual_mode: accrualMode,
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

    let { error } = await sb.from("medals").upsert(dbPayload, { onConflict: "code" });
    if (error && /column/i.test(error.message)) {
      const { unique_entity_label, unique_entity_target, ...fallback } = dbPayload;
      ({ error } = await sb.from("medals").upsert(fallback, { onConflict: "code" }));
    }
    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка сохранения: ${error.message}`;
      return;
    }

    const { error: delRulesErr } = await sb.from("medal_requirement_rules").delete().eq("medal_code", code);
    if (delRulesErr) {
      if (statusEl) statusEl.textContent = `Ошибка очистки правил: ${delRulesErr.message}`;
      return;
    }
    if (rules.length) {
      const { error: insRulesErr } = await sb.from("medal_requirement_rules").insert(rules);
      if (insRulesErr) {
        if (statusEl) statusEl.textContent = `Ошибка правил: ${insRulesErr.message}`;
        return;
      }
    }

    closeForm();
    if (statusEl) statusEl.textContent = `Медаль #${code} и правила (${rules.length}) сохранены.`;
    document.dispatchEvent(new CustomEvent("portal:medals-updated"));
  }

  async function deleteMedal() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("me-status");
    if (!sb || !editingCode) return;

    await sb.from("medal_requirement_rules").delete().eq("medal_code", editingCode);
    const { error } = await sb.from("medals").delete().eq("code", editingCode);
    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
      return;
    }

    closeForm();
    if (statusEl) statusEl.textContent = `Медаль #${editingCode} удалена.`;
    document.dispatchEvent(new CustomEvent("portal:medals-updated"));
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
    if (!medalsCache.length) {
      list.innerHTML = `<div class="muted">Список медалей пуст.</div>`;
      return;
    }
    list.innerHTML = medalsCache.map((raw) => {
      const m = normalizeMedal(raw);
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;background:var(--surface);">
          <div><strong>#${esc(m.code)}</strong> — ${esc(m.title)} <span class="muted">(${esc(GROUP_LABELS[m.group_key] || m.group_key)})</span></div>
          <button type="button" class="subtab-btn btn-sm" data-me-edit="${esc(m.code)}">✎</button>
        </div>
      `;
    }).join("");

    list.querySelectorAll("[data-me-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = medalsCache.find((x) => String(x.code) === String(btn.dataset.meEdit));
        if (m) openForm(m);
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
      btn.title = "Редактировать медаль";
      if (allowed && !btn.dataset.boundMedalEdit) {
        btn.dataset.boundMedalEdit = "1";
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const code = String(btn.dataset.editMedal);
          const m = medalsCache.find((x) => String(x.code) === code) || null;
          const p = ensurePanel();
          if (p) p.style.display = "";
          openForm(m);
          p?.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
```[cite: 7]
