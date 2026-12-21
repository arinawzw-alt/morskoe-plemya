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

  let medalsCache = [];
  let rulesByMedalCache = new Map();
  let editingCode = null;
  let sectionSettings = loadSectionSettings();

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

  window.getMedalSectionSettings = function () {
    return sectionSettings;
  };

  function canEditMedals() {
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
      panel.className = "card";
      panel.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">
          <h3 style="margin:0;">Редактор медалей и разделов</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="me-new-btn">+ Новая медаль</button>
            <button type="button" class="subtab-btn btn-sm" id="me-reload-btn">Обновить</button>
          </div>
        </div>
        <p class="muted" id="me-status" style="margin:8px 0 12px;"></p>

        <form id="me-form" style="display:none;margin-bottom:16px;padding:14px;border:1px solid var(--border);border-radius:14px;background:var(--surface-soft);">
          <div class="grid-2">
            <div>
              <label for="me-code">Код медали</label>
              <input type="text" id="me-code" required placeholder="3256" />
            </div>
            <div>
              <label for="me-title">Название</label>
              <input type="text" id="me-title" required />
            </div>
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
            <div>
              <label for="me-img">Путь к иконке</label>
              <input type="text" id="me-img" placeholder="./medals/3256.png" />
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
              <div><label for="me-t3">III ст.</label><input type="number" id="me-t3" /></div>
              <div><label for="me-t2">II ст.</label><input type="number" id="me-t2" /></div>
              <div><label for="me-t1">I ст.</label><input type="number" id="me-t1" /></div>
            </div>
          </div>
          <label for="me-desc">Описание / условия</label>
          <textarea id="me-desc" rows="3"></textarea>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px;">
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;">
              <input type="checkbox" id="me-self" style="width:auto;margin:0;" />
              <span>Разрешить самоотпись</span>
            </label>
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;">
              <input type="checkbox" id="me-req-no-prog" style="width:auto;margin:0;" />
              <span>Запрос без прогресса</span>
            </label>
            <label style="display:inline-flex;gap:6px;align-items:center;margin:0;">
              <input type="checkbox" id="me-archive" style="width:auto;margin:0;" />
              <span>Архив</span>
            </label>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn">Сохранить медаль</button>
            <button type="button" class="subtab-btn" id="me-cancel-btn">Отмена</button>
            <button type="button" class="subtab-btn" id="me-delete-btn" style="display:none;">Удалить</button>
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

  function openForm(medal) {
    const form = document.getElementById("me-form");
    if (!form) return;
    editingCode = medal?.code ? String(medal.code) : null;

    const codeInp = document.getElementById("me-code");
    codeInp.value = medal?.code ? String(medal.code) : "";
    codeInp.readOnly = Boolean(editingCode);

    document.getElementById("me-title").value = medal?.title || "";
    document.getElementById("me-group").value = medal?.group_key || "non_degree";
    document.getElementById("me-mode").value = medal?.accrual_mode || (medal?.self_reportable ? "self_report" : "commander");
    document.getElementById("me-img").value = medal?.image_path || (medal?.code ? `./medals/${medal.code}.png` : "");
    document.getElementById("me-t3").value = medal?.tier_3 ?? "";
    document.getElementById("me-t2").value = medal?.tier_2 ?? "";
    document.getElementById("me-t1").value = medal?.tier_1 ?? "";
    document.getElementById("me-desc").value = medal?.description || "";
    document.getElementById("me-self").checked = Boolean(medal?.self_reportable);
    document.getElementById("me-req-no-prog").checked = Boolean(medal?.requestable_without_progress);
    document.getElementById("me-archive").checked = Boolean(medal?.is_archived);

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

    const accrualMode = document.getElementById("me-mode").value;
    const payload = {
      code,
      title,
      group_key: document.getElementById("me-group").value,
      accrual_mode: accrualMode,
      image_path: document.getElementById("me-img").value.trim() || `./medals/${code}.png`,
      tier_3: parseNumOrNull("me-t3"),
      tier_2: parseNumOrNull("me-t2"),
      tier_1: parseNumOrNull("me-t1"),
      description: document.getElementById("me-desc").value.trim() || null,
      self_reportable: Boolean(document.getElementById("me-self").checked) || accrualMode === "self_report",
      requestable_without_progress: Boolean(document.getElementById("me-req-no-prog").checked),
      is_archived: Boolean(document.getElementById("me-archive").checked)
    };

    let res = editingCode
      ? await sb.from("medals").update(payload).eq("code", editingCode)
      : await sb.from("medals").insert(payload);

    if (res.error && /accrual_mode/i.test(res.error.message)) {
      const fallbackPayload = { ...payload };
      delete fallbackPayload.accrual_mode;
      res = editingCode
        ? await sb.from("medals").update(fallbackPayload).eq("code", editingCode)
        : await sb.from("medals").insert(fallbackPayload);
    }

    if (res.error) {
      if (statusEl) statusEl.textContent = `Ошибка сохранения: ${res.error.message}`;
      return;
    }

    closeForm();
    if (statusEl) statusEl.textContent = `Медаль #${code} сохранена.`;
    document.dispatchEvent(new CustomEvent("portal:medals-updated"));
  }

  async function deleteMedal() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("me-status");
    if (!sb || !editingCode) return;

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
    list.innerHTML = medalsCache.map((m) => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;background:#fff;">
        <div><strong>#${esc(m.code)}</strong> — ${esc(m.title)} <span class="muted">(${esc(m.group_key || "")})</span></div>
        <button type="button" class="subtab-btn btn-sm" data-me-edit="${esc(m.code)}">Править</button>
      </div>
    `).join("");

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
    if (Array.isArray(medals)) medalsCache = medals;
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
