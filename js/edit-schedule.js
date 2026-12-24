(function () {
  const DAY_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  let currentRows = [];
  let baselineById = new Map();
  let isSaving = false;
  let isSyncing = false;

  function canEditSchedule() {
    const role = String(window.portal?.role || window.portal?.profile?.role || "").trim().toLowerCase();
    const isStaff = typeof window.isStaffRole === "function"
      ? window.isStaffRole(role)
      : (window.STAFF_ROLES instanceof Set ? window.STAFF_ROLES.has(role) : role === "создатель");
    return isStaff && typeof window.isEditMode === "function" && window.isEditMode();
  }

  function normalizeCells(raw) {
    let arr = raw;
    if (typeof arr === "string") {
      try { arr = JSON.parse(arr); } catch (_) { arr = []; }
    }
    if (!Array.isArray(arr)) arr = [];
    return Array.from({ length: 7 }, (_, i) => {
      const dayItems = arr[i];
      if (!Array.isArray(dayItems)) return [];
      return dayItems.map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object") {
          return String(item.title || item.text || item.label || item.name || "").trim();
        }
        return String(item ?? "").trim();
      }).filter(Boolean);
    });
  }

  function normalizeClanCols(raw) {
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 7))].sort((a, b) => a - b);
  }

  function serializeRowState(timeLabel, cells, clanCols) {
    return JSON.stringify({
      time_label: String(timeLabel || "").trim(),
      cells: normalizeCells(cells),
      clan_cols: normalizeClanCols(clanCols)
    });
  }

  async function waitForSupabase(timeoutMs = 5000) {
    if (window.portal?.supabase) return window.portal.supabase;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (window.portal?.supabase) return window.portal.supabase;
      await new Promise((r) => setTimeout(r, 100));
    }
    return window.portal?.supabase || null;
  }

  function ensurePanel() {
    let panel = document.getElementById("schedule-editor-panel");
    if (panel) return panel;

    const main = document.querySelector("main");
    if (!main) return null;

    panel = document.createElement("section");
    panel.id = "schedule-editor-panel";
    panel.className = "card staff-only";
    panel.style.marginTop = "16px";
    panel.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">
        <h3 style="margin:0;">Редактор расписания</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="subtab-btn" id="sched-reload-btn">Обновить из базы</button>
          <button type="button" class="btn" id="sched-save-all-btn">Сохранить изменения</button>
        </div>
      </div>
      <p class="muted" id="sched-editor-status" style="margin:8px 0 12px;">Каждая строка — отдельное событие дня (по одному на строку).</p>
      <div id="sched-editor-grid" style="overflow-x:auto;"></div>
    `;

    main.appendChild(panel);
    document.getElementById("sched-reload-btn")?.addEventListener("click", syncScheduleEditor);
    document.getElementById("sched-save-all-btn")?.addEventListener("click", saveChangedRows);
    return panel;
  }

  async function fetchRows() {
    const sb = await waitForSupabase(3000);
    const statusEl = document.getElementById("sched-editor-status");
    if (!sb) {
      if (statusEl) statusEl.textContent = "Нет подключения к базе данных.";
      return [];
    }

    const { data, error } = await sb
      .from("schedule_slots")
      .select("id,sort_order,time_label,start_min,end_min,clan_cols,cells,updated_at")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка загрузки: ${error.message}`;
      return [];
    }
    return data || [];
  }

  function buildEditorTable(rows) {
    const wrap = document.getElementById("sched-editor-grid");
    if (!wrap) return;

    currentRows = Array.isArray(rows) ? rows : [];
    baselineById = new Map();

    if (!currentRows.length) {
      wrap.innerHTML = `<p class="muted">В таблице schedule_slots пока нет строк.</p>`;
      return;
    }

    const head = DAY_LABELS.map((d) => `<th style="padding:8px;border-bottom:1px solid var(--border);">${d}</th>`).join("");
    const body = currentRows.map((row) => {
      const cells = normalizeCells(row.cells);
      const clanCols = normalizeClanCols(row.clan_cols);
      const clanSet = new Set(clanCols);

      baselineById.set(String(row.id), serializeRowState(row.time_label, cells, clanCols));

      const tds = DAY_LABELS.map((dayLabel, dayIdx) => {
        const textVal = window.escapeHtml((cells[dayIdx] || []).join("\n"));
        const checked = clanSet.has(dayIdx) ? "checked" : "";
        return `
          <td style="padding:6px;vertical-align:top;min-width:155px;border-bottom:1px solid var(--border);">
            <textarea class="sched-cell-text" data-row-id="${row.id}" data-day="${dayIdx}" rows="3" placeholder="${dayLabel}: события..." style="font-size:0.84rem;margin-bottom:4px;">${textVal}</textarea>
            <label style="display:inline-flex;gap:5px;align-items:center;font-size:0.8rem;cursor:pointer;">
              <input type="checkbox" class="sched-clan-check" data-row-id="${row.id}" data-day="${dayIdx}" ${checked} style="width:auto;margin:0;" />
              <span>Племенной</span>
            </label>
          </td>
        `;
      }).join("");

      return `
        <tr>
          <th style="padding:8px;text-align:left;vertical-align:top;white-space:nowrap;border-bottom:1px solid var(--border);">
            <input type="text" class="sched-time-label" data-row-id="${row.id}" value="${window.escapeHtml(row.time_label || "")}" style="width:120px;" />
          </th>
          ${tds}
        </tr>
      `;
    }).join("");

    wrap.innerHTML = `
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:left;">Время</th>
            ${head}
          </tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    `;
  }

  function collectDirtyRows() {
    const dirty = [];

    for (const row of currentRows) {
      const id = row.id;
      const key = String(id);
      const labelInput = document.querySelector(`.sched-time-label[data-row-id="${id}"]`);
      const time_label = labelInput ? labelInput.value.trim() : String(row.time_label || "").trim();

      const cells = Array.from({ length: 7 }, (_, dayIdx) => {
        const ta = document.querySelector(`.sched-cell-text[data-row-id="${id}"][data-day="${dayIdx}"]`);
        const raw = ta ? ta.value : "";
        return raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      });

      const clan_cols = [];
      for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
        const cb = document.querySelector(`.sched-clan-check[data-row-id="${id}"][data-day="${dayIdx}"]`);
        if (cb?.checked) clan_cols.push(dayIdx);
      }

      const nextSig = serializeRowState(time_label, cells, clan_cols);
      if (nextSig !== baselineById.get(key)) {
        dirty.push({ id, key, time_label, cells, clan_cols, nextSig });
      }
    }

    return dirty;
  }

  async function saveChangedRows() {
    if (isSaving) return;
    const sb = await waitForSupabase(2000);
    const statusEl = document.getElementById("sched-editor-status");
    const saveBtn = document.getElementById("sched-save-all-btn");
    if (!sb || !currentRows.length) return;

    const dirty = collectDirtyRows();
    if (!dirty.length) {
      if (statusEl) statusEl.textContent = "Нет несохранённых изменений.";
      return;
    }

    isSaving = true;
    if (saveBtn) saveBtn.disabled = true;
    if (statusEl) statusEl.textContent = `Сохраняем изменённые строки (${dirty.length})...`;

    const nowIso = new Date().toISOString();
    const results = await Promise.all(
      dirty.map(async (item) => {
        const { error } = await sb
          .from("schedule_slots")
          .update({
            time_label: item.time_label,
            cells: item.cells,
            clan_cols: item.clan_cols,
            updated_at: nowIso
          })
          .eq("id", item.id);
        return { item, error };
      })
    );

    const failed = [];
    let savedCount = 0;

    for (const { item, error } of results) {
      if (error) {
        failed.push(`#${item.id}: ${error.message}`);
      } else {
        savedCount += 1;
        baselineById.set(item.key, item.nextSig);
        const target = currentRows.find((r) => String(r.id) === item.key);
        if (target) {
          target.time_label = item.time_label;
          target.cells = item.cells;
          target.clan_cols = item.clan_cols;
          target.updated_at = nowIso;
        }
      }
    }

    isSaving = false;
    if (saveBtn) saveBtn.disabled = false;

    if (failed.length) {
      if (statusEl) {
        statusEl.textContent = `Сохранено ${savedCount} из ${dirty.length}. Ошибки: ${failed.join("; ")}`;
      }
    } else if (statusEl) {
      statusEl.textContent = `Сохранено строк: ${savedCount}.`;
    }

    if (savedCount > 0) {
      document.dispatchEvent(new CustomEvent("portal:schedule-updated"));
    }
  }

  async function syncScheduleEditor() {
    if (isSyncing) return;
    const panel = document.getElementById("schedule-editor-panel");
    if (!canEditSchedule()) {
      if (panel) panel.style.display = "none";
      return;
    }

    isSyncing = true;
    try {
      const activePanel = ensurePanel();
      if (!activePanel) return;
      activePanel.style.display = "";
      const rows = await fetchRows();
      buildEditorTable(rows);
    } finally {
      isSyncing = false;
    }
  }

  window.initScheduleEditor = syncScheduleEditor;

  document.addEventListener("portal:edit-mode-change", syncScheduleEditor);
  document.addEventListener("DOMContentLoaded", () => {
    syncScheduleEditor();
  });
})();
