(function () {
  const DAYS = [
    { key: "mon", label: "Пн" },
    { key: "tue", label: "Вт" },
    { key: "wed", label: "Ср" },
    { key: "thu", label: "Чт" },
    { key: "fri", label: "Пт" },
    { key: "sat", label: "Сб" },
    { key: "sun", label: "Вс" }
  ];

  const DEFAULT_ROWS = [
    { key: "morning", label: "Утро" },
    { key: "day", label: "День" },
    { key: "evening", label: "Вечер" },
    { key: "night", label: "Ночь" }
  ];

  function canEditSchedule() {
    const role = String(window.portal?.role || window.portal?.profile?.role || "").trim().toLowerCase();
    const staffRoles = new Set([
      "admin",
      "создатель",
      "хранитель моря",
      "командир",
      "глава",
      "ответственный"
    ]);
    return staffRoles.has(role) && typeof window.isEditMode === "function" && window.isEditMode();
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
        <h3 style="margin:0;">Редактор расписания (schedule_slots)</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="subtab-btn" id="sched-template-btn">Загрузить шаблон недели</button>
          <button type="button" class="btn" id="sched-save-all-btn">Сохранить все слоты</button>
        </div>
      </div>
      <p class="muted" id="sched-editor-status" style="margin:8px 0 12px;">Правьте события прямо в ячейках и сохраните в Supabase.</p>
      <div id="sched-editor-grid" style="overflow-x:auto;"></div>
    `;

    main.appendChild(panel);

    document.getElementById("sched-template-btn")?.addEventListener("click", loadWeekTemplate);
    document.getElementById("sched-save-all-btn")?.addEventListener("click", saveAllSlots);

    return panel;
  }

  async function fetchSlots() {
    const sb = window.portal?.supabase;
    if (!sb) return [];
    const { data, error } = await sb
      .from("schedule_slots")
      .select("id,day_key,slot_key,title,note,is_tribe_day,updated_at")
      .order("day_key", { ascending: true });

    if (error) {
      const statusEl = document.getElementById("sched-editor-status");
      if (statusEl) statusEl.textContent = `Ошибка загрузки слотов: ${error.message}`;
      return [];
    }
    return data || [];
  }

  function buildEditorTable(slots) {
    const wrap = document.getElementById("sched-editor-grid");
    if (!wrap) return;

    const map = new Map();
    (slots || []).forEach((s) => {
      map.set(`${s.day_key}:${s.slot_key}`, s);
    });

    const headCells = DAYS.map((d) => `<th style="padding:8px;border-bottom:1px solid var(--border);">${d.label}</th>`).join("");
    const bodyRows = DEFAULT_ROWS.map((row) => {
      const cells = DAYS.map((day) => {
        const slot = map.get(`${day.key}:${row.key}`) || {};
        const title = window.escapeHtml(slot.title || "");
        const note = window.escapeHtml(slot.note || "");
        const checked = slot.is_tribe_day ? "checked" : "";
        return `
          <td style="padding:6px;vertical-align:top;min-width:150px;">
            <input type="text" class="sched-title" data-day="${day.key}" data-slot="${row.key}" value="${title}" placeholder="Событие" style="margin-bottom:4px;" />
            <input type="text" class="sched-note" data-day="${day.key}" data-slot="${row.key}" value="${note}" placeholder="Заметка" style="font-size:0.82rem;margin-bottom:4px;" />
            <label style="display:inline-flex;gap:5px;align-items:center;font-size:0.8rem;cursor:pointer;">
              <input type="checkbox" class="sched-tribe" data-day="${day.key}" data-slot="${row.key}" ${checked} style="width:auto;margin:0;" />
              <span>Племенной</span>
            </label>
          </td>
        `;
      }).join("");

      return `
        <tr>
          <th style="padding:8px;text-align:left;white-space:nowrap;">${row.label}</th>
          ${cells}
        </tr>
      `;
    }).join("");

    wrap.innerHTML = `
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:left;">Время</th>
            ${headCells}
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>
    `;
  }

  function loadWeekTemplate() {
    document.querySelectorAll(".sched-title").forEach((input) => {
      if (!input.value.trim()) {
        const slot = input.dataset.slot;
        if (slot === "evening") input.value = "Общий сбор / патруль";
      }
    });
    const statusEl = document.getElementById("sched-editor-status");
    if (statusEl) statusEl.textContent = "Шаблон подставлен в пустые вечерние слоты. Нажмите «Сохранить все слоты».";
  }

  async function saveAllSlots() {
    const sb = window.portal?.supabase;
    const statusEl = document.getElementById("sched-editor-status");
    if (!sb) return;

    const payload = [];
    document.querySelectorAll(".sched-title").forEach((titleInput) => {
      const day = titleInput.dataset.day;
      const slot = titleInput.dataset.slot;
      const noteInput = document.querySelector(`.sched-note[data-day="${day}"][data-slot="${slot}"]`);
      const tribeInput = document.querySelector(`.sched-tribe[data-day="${day}"][data-slot="${slot}"]`);

      payload.push({
        day_key: day,
        slot_key: slot,
        title: titleInput.value.trim(),
        note: noteInput ? noteInput.value.trim() : "",
        is_tribe_day: Boolean(tribeInput?.checked),
        updated_at: new Date().toISOString()
      });
    });

    if (statusEl) statusEl.textContent = "Сохраняем...";

    const { error } = await sb
      .from("schedule_slots")
      .upsert(payload, { onConflict: "day_key,slot_key" });

    if (error) {
      if (statusEl) statusEl.textContent = `Ошибка сохранения: ${error.message}`;
      return;
    }

    if (statusEl) statusEl.textContent = "Расписание сохранено.";
    document.dispatchEvent(new CustomEvent("portal:schedule-updated"));
  }

  async function syncScheduleEditor() {
    const panel = document.getElementById("schedule-editor-panel");
    if (!canEditSchedule()) {
      if (panel) panel.style.display = "none";
      return;
    }
    const activePanel = ensurePanel();
    if (!activePanel) return;
    activePanel.style.display = "";
    const slots = await fetchSlots();
    buildEditorTable(slots);
  }

  window.initScheduleEditor = syncScheduleEditor;

  document.addEventListener("portal:edit-mode-change", syncScheduleEditor);
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(syncScheduleEditor, 120);
  });
})();
