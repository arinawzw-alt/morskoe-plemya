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

  let medalsList = [];
  let rulesMap = new Map();
  let editingCode = null;
  let forceCreateMode = false;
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

  async function uploadMedalImage(file, medalCode) {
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
        const { data } = sb.storage.from(bucket).getPublicUrl(filePath);
        return { url: data?.publicUrl || "", bucket, path: filePath };
      }
      lastErr = error;
    }

    return {
      error: lastErr || new Error("Не удалось загрузить файл ни в один бакет Storage.")
    };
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

    const wasVisible = host.style.display === "block" && host.querySelector("#medal-edit-form");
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
    const groupVal = m?.group_key ?? "team_medals";
    const imgVal = uploadedImagePath || m?.image_path || (codeVal ? `./medals/${codeVal}.png` : "");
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
              <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--border);font-size:0.86rem;">
                <div>
                  <strong>${esc(r.label || "Правило")}</strong>
                  <span class="muted">· ${esc(r.points ?? 0)} / ${esc(r.unit || "шт.")}</span>
                  ${r.is_self_report ? `<span class="muted">· самоотпись</span>` : `<span class="muted">· командир</span>`}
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
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <h3 style="margin:0;">${m ? `Редактор медали #${esc(m.code)}` : "Новая медаль"}</h3>
            <button type="button" class="btn btn-sm" id="me-add-new-btn">+ Добавить медаль</button>
          </div>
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

          <div style="grid-column:1 / -1;display:grid;gap:8px;padding:10px;border-radius:12px;background:var(--surface-soft);border:1px solid var(--border);">
            <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
              <img id="me-img-preview" src="${esc(imgVal)}" alt="" style="width:48px;height:48px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid var(--border);" onerror="this.style.opacity=0.3" />
              <div style="flex:1 1 240px;display:grid;gap:6px;">
                <label style="margin:0;">
                  Путь или ссылка на иконку
                  <input type="text" id="me-img" value="${esc(imgVal)}" placeholder="./medals/3301.png или https://..." />
                </label>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                  <input type="file" id="me-img-file" accept="image/*" style="max-width:280px;" />
                  <button type="button" class="subtab-btn btn-sm" id="me-upload-img-btn">Загрузить картинку</button>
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

          <div style="display:flex;flex-wrap:wrap;gap:14px;grid-column:1 / -1;align-items:center;">
            <label class="rule-row" style="margin:0;">
              <input type="checkbox" id="me-self-report" ${selfRep ? "checked" : ""} />
              <span>Игрок может отписывать сам (self_reportable)</span>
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
            ${m ? `<button type="button" class="subtab-btn" id="me-cancel">Сбросить выбор</button>` : ""}
            <span class="muted" id="me-status" style="font-size:0.84rem;"></span>
          </div>
        </form>

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span class="muted" style="font-size:0.82rem;">В архиве (${archivedList.length}):</span>
          ${archivedChips}
        </div>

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
    const imgInput = document.getElementById("me-img");
    const imgPreview = document.getElementById("me-img-preview");
    const uploadStatus = document.getElementById("me-upload-status");

    imgInput?.addEventListener("input", () => {
      if (imgPreview) {
        imgPreview.src = imgInput.value.trim();
        imgPreview.style.opacity = "1";
      }
    });

    document.getElementById("me-add-new-btn")?.addEventListener("click", () => {
      editingCode = null;
      forceCreateMode = true;
      uploadedImagePath = "";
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
      if (uploadStatus) uploadStatus.textContent = "Загрузка...";

      const res = await uploadMedalImage(file, codeForName);
      if (res.error) {
        if (uploadStatus) uploadStatus.textContent = `Ошибка: ${res.error.message}`;
        return;
      }

      uploadedImagePath = res.url;
      if (imgInput) imgInput.value = res.url;
      if (imgPreview) {
        imgPreview.src = res.url;
        imgPreview.style.opacity = "1";
      }
      if (uploadStatus) uploadStatus.textContent = `Загружено в ${res.bucket}`;
    });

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
      forceCreateMode = false;
      uploadedImagePath = "";
      await refreshData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-archive-btn")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      if (statusEl) statusEl.textContent = "Архивация...";
      const { error } = await archiveMedal(m, true);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка архивации: ${error.message}`;
        return;
      }
      await refreshData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-unarchive-btn")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      if (statusEl) statusEl.textContent = "Возврат из архива...";
      const { error } = await archiveMedal(m, false);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка: ${error.message}`;
        return;
      }
      await refreshData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    document.getElementById("me-cancel")?.addEventListener("click", () => {
      editingCode = null;
      forceCreateMode = false;
      uploadedImagePath = "";
      renderPanel();
    });

    document.getElementById("me-delete")?.addEventListener("click", async () => {
      if (!m || !canEditMedals()) return;
      if (!confirm(`Удалить медаль #${m.code} «${m.title || ""}» навсегда?`)) return;
      const sb = window.portal?.supabase;
      if (!sb) return;
      const { error } = await sb.from("medals").delete().eq("code", m.code);
      if (error) {
        if (statusEl) statusEl.textContent = `Ошибка удаления: ${error.message}`;
        return;
      }
      editingCode = null;
      forceCreateMode = false;
      uploadedImagePath = "";
      await refreshData();
      renderPanel();
      syncButtons();
      document.dispatchEvent(new CustomEvent("portal:medals-updated"));
    });

    host.querySelectorAll("[data-pick-medal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingCode = btn.getAttribute("data-pick-medal");
        forceCreateMode = false;
        uploadedImagePath = "";
        renderPanel();
      });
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
    const stateKey = `${active}|${getUserRole()}|${forceCreateMode ? "new" : (editingCode ?? "")}|${medalsList.length}`;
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
        forceCreateMode = false;
        uploadedImagePath = "";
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
    bindOnce();
    await syncAll(true);
  };

  window.syncMedalsEditorButtons = syncButtons;

  document.addEventListener("DOMContentLoaded", () => {
    bindOnce();
    setTimeout(() => syncAll(true), 400);
  });
})();
