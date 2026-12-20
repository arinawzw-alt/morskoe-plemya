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
    ["event_medals", "Событийные (скрыты в каталоге)"],
    ["archive_medals", "Архивные (скрыты в каталоге)"]
  ];

  let medalsList = [];
  let rulesMap = new Map();
  let editingCode = null;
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
  }

  function parseNullableNum(val) {
    const s = String(val ?? "").trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function renderPanel() {
    const host = ensureHost();
    const active = canEditMedals();

    if (!active) {
      host.innerHTML = "";
      host.style.display = "none";
      return;
    }

    const wasVisible = host.style.display === "block" && host.querySelector("#medal-edit-form");
    const focusedInside = host.contains(document.activeElement);
    if (wasVisible && focusedInside) return;

    host.style.display = "block";
    const m =
      editingCode != null
        ? medalsList.find((x) => String(x.code) === String(editingCode)) || null
        : null;

    const codeVal = m?.code ?? "";
    const titleVal = m?.title ?? "";
    const groupVal = m?.group_key ?? "team_medals";
    const imgVal = m?.image_path ?? (codeVal ? `./medals/${codeVal}.png` : "");
    const t3Val = m?.tier_3 ?? "";
    const t2Val = m?.tier_2 ?? "";
    const t1Val = m?.tier_1 ?? "";
    const selfRep = Boolean(m?.self_reportable);
    const reqNoProg = Boolean(m?.requestable_without_progress);
    const rules = m ? rulesMap.get(String(m.code)) || [] : [];

    const groupOpts = GROUP_OPTIONS.map(
      ([val, label]) =>
        `<option value="${esc(val)}" ${groupVal === val ? "selected" : ""}>${esc(label)}</option>`
    ).join("");

    const rulesRows = rules.length
      ? rules
          .map(
            (r) => `
              <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--border);font-size:0.86rem;">
                <div>
                  <strong>${esc(r.label || "Правило")}</strong>
                  <span class="muted">· ${esc(r.points ?? 0)} / ${esc(r.unit || "шт.")}</span>
                  ${r.is_self_report ? `<span class="muted">· самоотпись</span>` : ""}
                </div>
                <button type="button" class="subtab-btn btn-sm" data-del-rule-id="${esc(r.id)}">Удалить</button>
              </div>
            `
          )
          .join("")
      : `<div class="muted" style="font-size:0.85rem;">Правил для этой медали пока нет.</div>`;

    host.innerHTML = `
      <div class="card" style="margin-top:18px;border:1px solid var(--accent);background:var(--surface);">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <h3 style="margin:0;">${m ? `Редактор медали #${esc(m.code)}` : "Новая медаль"}</h3>
          <span class="muted" style="font-size:0.82rem;">роль: ${esc(getUserRole() || "—")} · edit: да</span>
        </div>

        <form id="medal-edit-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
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
            Путь к иконке
            <input type="text" id="me-img" value="${esc(imgVal)}" placeholder="./medals/3301.png" />
          </label>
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

          <div style="display:flex;flex-wrap:wrap;gap:14px;grid-column:1 / -1;align-items:center;">
            <label class="rule-row" style="margin:0;">
              <input type="checkbox" id="me-self-report" ${selfRep ? "checked" : ""} />
              <span>Разрешить отпись (self_reportable)</span>
            </label>
            <label class="rule-row" style="margin:0;">
              <input type="checkbox" id="me-req-no-prog" ${reqNoProg ? "checked" : ""} />
              <span>Запрос без прогресса</span>
            </label>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;align-items:center;">
            <button type="submit" class="btn">${m ? "Сохранить медаль" : "Создать медаль"}</button>
            ${m ? `<button type="button" class="subtab-btn" id="me-cancel">Сбросить выбор</button>` : ""}
            ${m ? `<button type="button" class="subtab-btn" id="me-delete" style="border-color:var(--accent);color:var(--accent-dark);">Удалить медаль</button>` : ""}
            <span class="muted" id="me-status" style="font-size:0.84rem;"></span>
          </div>
        </form>

        ${
          m
            ? `
              <hr style="margin:16px 0;border:none;border-top:1px solid var(--border);" />
              <div style="display:grid;gap:10px;">
                <strong>Правила отписи (medal_requirement_rules)</strong>
                <div style="display:grid;gap:6px;">${rulesRows}</div>
                <div style="display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:8px;align-items:end;">
                  <input type="text" id="mr-label" placeholder="Текст пункта требования" />
                  <input type="number" step="any" id="mr-points" placeholder="Баллы" />
                  <input type="text" id="mr-unit" placeholder="Ед. (шт.)" value="шт." />
                  <button type="button" class="subtab-btn" id="mr-add-btn">+ Правило</button>
                </div>
                <label class="rule-row" style="margin:0;width:fit-content;">
                  <input type="checkbox" id="mr-self" checked />
                  <span>Учитывать для самоотписи</span>
                </label>
              </div>
            `
            : ""
        }
      </div>
    `;

    const statusEl = document.getElementById("me-status");

    document.getElementById("medal-edit-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sb = window.portal?.supabase;
      if (!sb || !canEditMedals()) return;

      const code = String(document.getElementById("me-code").value || "").trim();
      const payload = {
        code,
        title: String(document.getElementById("me-title").value || "").trim(),
        group_key: document.getElementById("me-group").value,
        image_path: String(document.getElementById("me-img").value || "").trim() || `./medals/${code}.png`,
        tier_3: parseNullableNum(document.getElementById("me-t3").value),
        tier_2: parseNullableNum(document.getElementById("me-t2").value),
        tier_1: parseNullableNum(document.getElementById("me-t1").value),
        self_reportable: Boolean(document.getElementById("me-self-report").checked),
        requestable_without_progress: Boolean(document.getElementById("me-req-no-prog").checked)
      };

      if (statusEl) statusEl.textContent = "Сохранение...";

      const res = m
        ? await sb.from("medals").update(payload).eq("code", m.code)
        : await sb.from("medals").insert(payload);

      if (res.error) {
        if (statusEl) statusEl.textContent = `Ошибка: ${res.error.message}`;
        return;
      }

      editingCode = code;
      await refreshData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-cancel")?.addEventListener("click", () => {
      editingCode = null;
      renderPanel();
    });

    document.getElementById("me-delete")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      const sb = window.portal?.supabase;
      if (!sb) return;
      const { error } = await sb.from("medals").delete().eq("code", m.code);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
        return;
      }
      editingCode = null;
      await refreshData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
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
        medal_code: String(m.code),
        label,
        points,
        unit,
        is_self_report: isSelf,
        sort_order: rules.length + 1
      });
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка правила: ${error.message}`;
        return;
      }
      await refreshData();
      renderPanel();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    host.querySelectorAll("[data-del-rule-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sb = window.portal?.supabase;
        const ruleId = btn.getAttribute("data-del-rule-id");
        if (!sb || !ruleId || !canEditMedals()) return;
        const { error } = await sb.from("medal_requirement_rules").delete().eq("id", ruleId);
        if (error) {
          if (statusEl) statusEl.textContent = `Ошибка: ${error.message}`;
          return;
        }
        await refreshData();
        renderPanel();
        document.dispatchEvent(new CustomEvent("portal:medals-updated"));
      });
    });
  }

  function syncButtons() {
    const canEdit = canEditMedals();
    document.querySelectorAll("[data-edit-medal]").forEach((btn) => {
      btn.style.display = canEdit ? "" : "none";
    });
  }

  async function syncAll(force = false) {
    const active = canEditMedals();
    const stateKey = `${active}|${getUserRole()}|${editingCode ?? ""}`;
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
        editingCode = editBtn.getAttribute("data-edit-medal");
        syncAll(true);
        document.getElementById("medal-editor-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }

      if (e.target.closest("#site-header button, #site-header a, [data-edit-toggle], #edit-mode-btn, .edit-mode-toggle")) {
        setTimeout(() => syncAll(true), 80);
      }
    });

    document.addEventListener("portal:edit-mode-change", () => {
      if (!canEditMedals()) editingCode = null;
      syncAll(true);
    });

    setInterval(() => {
      syncAll(false);
    }, 500);
  }

  window.initMedalsEditor = async function initMedalsEditor(rows, rulesByMedal) {
    if (Array.isArray(rows)) medalsList = rows;
    if (rulesByMedal instanceof Map) rulesMap = rulesByMedal;
    bindOnce();
    await syncAll(true);
  };

  window.syncMedalsEditorButtons = syncButtons;

  document.addEventListener("DOMContentLoaded", () => {
    bindOnce();
    setTimeout(() => syncAll(true), 400);
  });
})();
