<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Морское племя — Медали</title>
  <link rel="icon" href="data:," />
  <link rel="stylesheet" href="./style.css" />
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script src="./app.js"></script>
  <script src="./js/edit-medals.js" defer></script>
  <style>
    .medals-head { text-align: center; margin: 6px 0 20px; }
    .medals-head h1 { margin: 0; letter-spacing: 0.04em; }
    .medals-sub { margin-top: 4px; color: var(--muted); font-size: 0.95rem; }

    .hero-medal-card {
      display: flex;
      gap: 18px;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
    }
    .hero-medal-main { display: flex; gap: 16px; align-items: center; flex: 1 1 420px; }
    .hero-medal-body { flex: 1 1 280px; }
    .hero-medal-top { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; flex-wrap: wrap; }
    .hero-actions { display: flex; gap: 10px; flex-wrap: wrap; }

    .scale-bar {
      margin-top: 8px;
      height: 10px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .scale-fill { height: 100%; background: var(--accent); transition: width 0.25s ease; }
    .scale-meta-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-top: 6px;
      font-size: 0.78rem;
      color: var(--muted);
    }
    .scale-counter {
      font-weight: 700;
      color: var(--text);
      white-space: nowrap;
    }
    .scale-ticks {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
      flex: 1 1 auto;
      font-size: 0.78rem;
      color: var(--muted);
      text-align: center;
    }
    .scale-ticks .done { color: var(--accent-dark); font-weight: 700; }

    .medal-sections {
      display: grid;
      gap: 24px;
      margin-top: 16px;
    }
    .medal-section-title {
      margin: 0 0 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border);
      font-size: 1.15rem;
      letter-spacing: 0.02em;
    }
    .medal-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
      gap: 16px;
    }
    .medal-card-clean {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      text-align: center;
    }
    .medal-card-img {
      width: 64px;
      height: 64px;
      object-fit: contain;
      margin: 4px auto 8px;
      display: block;
    }
    .medal-card-title {
      font-weight: 700;
      font-size: 1rem;
      line-height: 1.3;
    }
    .medal-card-footer {
      display: flex;
      gap: 8px;
      justify-content: center;
      flex-wrap: wrap;
      min-height: 32px;
    }
    .btn-sm {
      padding: 6px 12px;
      font-size: 0.84rem;
      border-radius: 10px;
    }

    .portal-modal {
      position: fixed;
      inset: 0;
      background: rgba(36, 17, 6, 0.45);
      display: none;
      place-items: center;
      padding: 16px;
      z-index: 50;
    }
    .portal-modal.open { display: grid; }
    .portal-modal-card {
      width: min(560px, 100%);
      max-height: 90vh;
      overflow: auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 22px;
      box-shadow: var(--shadow);
    }
    .modal-head {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
      margin-bottom: 12px;
    }
    .rules-list { display: grid; gap: 8px; margin: 8px 0 14px; }
    .rule-row {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding: 9px 11px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      font-size: 0.9rem;
      cursor: pointer;
    }
    .rule-row input { width: auto; margin: 2px 0 0; flex: 0 0 auto; }
  </style>
</head>
<body>
  <header id="site-header"></header>

  <main>
    <div class="medals-head">
      <h1>МЕДАЛИ ПЛЕМЕНИ</h1>
      <div class="medals-sub">[ Активное участие в жизни племени ]</div>
    </div>

    <section class="card hero-medal-card" id="hero-medal-box">
      <div class="hero-medal-main">
        <img class="medal-preview" id="hero-icon" src="./medals/3256.png" alt="" onerror="this.style.opacity=0.35" />
        <div class="hero-medal-body">
          <div class="hero-medal-top">
            <strong id="hero-title">Медаль за активное участие в жизни племени</strong>
            <span id="hero-points">0 / 20 баллов</span>
          </div>
          <div class="scale-bar"><div class="scale-fill" id="hero-bar" style="width:0%"></div></div>
        </div>
      </div>
      <div class="hero-actions">
        <button type="button" class="btn" id="hero-report-btn">Отписать</button>
        <button type="button" class="subtab-btn" id="hero-request-btn" style="display:none;">Запросить</button>
        <button type="button" class="subtab-btn" data-edit-medal="3256" style="display:none;">Править</button>
      </div>
    </section>

    <div class="subtabs" id="group-filter-tabs">
      <button type="button" class="subtab-btn active" data-group="all">Все</button>
      <button type="button" class="subtab-btn" data-group="team_medals">Командные</button>
      <button type="button" class="subtab-btn" data-group="island_medals">Островные</button>
      <button type="button" class="subtab-btn" data-group="resource_medals">Ресурсы</button>
      <button type="button" class="subtab-btn" data-group="req_step_medals">Требования (степ.)</button>
      <button type="button" class="subtab-btn" data-group="non_degree">Нестепенные</button>
    </div>

    <div id="medals-feedback" class="notice" style="display:none;"></div>
    <section class="medal-sections" id="medals-grid">
      <div class="mini-card muted">Загрузка медалей...</div>
    </section>

    <section id="medal-editor-panel" style="display:none;"></section>
  </main>

  <div class="portal-modal" id="report-modal" aria-hidden="true">
    <div class="portal-modal-card">
      <div class="modal-head">
        <div>
          <div class="muted" style="font-size:0.85rem;">Отпись и требования</div>
          <h3 id="report-modal-title" style="margin:2px 0 0;">Медаль</h3>
        </div>
        <button type="button" class="subtab-btn" data-close-modal="report-modal">Закрыть</button>
      </div>

      <div class="muted" style="margin-bottom:6px;">Отметьте выполненные пункты:</div>
      <div id="report-rules-box" class="rules-list"></div>

      <label for="report-kind">Тип отписи</label>
      <select id="report-kind">
        <option value="medal_progress">Прогресс / требования медали</option>
        <option value="resources">Ресурсы</option>
      </select>

      <label for="report-delta">Прирост прогресса</label>
      <input id="report-delta" type="number" step="0.5" value="0" />

      <label for="report-summary">Описание / ссылка на отчёт</label>
      <textarea id="report-summary" rows="3" placeholder="Что выполнено"></textarea>

      <button type="button" class="btn" id="report-submit-btn">Отправить отпись</button>
    </div>
  </div>

  <div class="portal-modal" id="request-modal" aria-hidden="true">
    <div class="portal-modal-card">
      <div class="modal-head">
        <div>
          <div class="muted" style="font-size:0.85rem;">Запрос на выдачу</div>
          <h3 id="request-modal-title" style="margin:2px 0 0;">Медаль</h3>
        </div>
        <button type="button" class="subtab-btn" data-close-modal="request-modal">Закрыть</button>
      </div>

      <label for="request-kind">Тип запроса</label>
      <select id="request-kind">
        <option value="medal">Медаль</option>
        <option value="shop">Покупка в магазине</option>
      </select>

      <label for="request-target">Код медали или товар</label>
      <input id="request-target" type="text" readonly />

      <label for="request-details">Комментарий для ответственных</label>
      <textarea id="request-details" rows="3" placeholder="Детали заявки"></textarea>

      <button type="button" class="btn" id="request-submit-btn">Отправить запрос</button>
    </div>
  </div>

  <footer id="site-footer"></footer>

  <script>
    const HERO_CODE = "3256";
    const HERO_GOAL = 20;
    const GROUP_ORDER = [
      ["team_medals", "Командные"],
      ["island_medals", "Островные"],
      ["resource_medals", "Ресурсы"],
      ["req_step_medals", "Требования (степенные)"],
      ["non_degree", "Нестепенные"]
    ];

    let sb = null;
    let user = null;
    let medals = [];
    let progressMap = new Map();
    let ownedMap = new Map();
    let rulesByMedal = new Map();
    let activeGroup = "all";
    let activeMedalCode = null;
    let loadError = "";

    function degreePoints(degree) {
      const d = String(degree || "").trim().toUpperCase();
      if (d === "I" || d === "1") return 3;
      if (d === "II" || d === "2") return 2;
      if (d === "III" || d === "3") return 1;
      return 0;
    }

    function normalizeDegrees(list) {
      return new Set((list || []).map((d) => String(d || "").trim().toUpperCase()));
    }

    function hasDegree(ownedSet, roman, num) {
      return ownedSet.has(roman) || ownedSet.has(String(num));
    }

    function canRequestMedal(m, progVal, ownedDegrees) {
      const owned = normalizeDegrees(ownedDegrees);
      const t3 = m.tier_3 != null ? Number(m.tier_3) : null;
      const t2 = m.tier_2 != null ? Number(m.tier_2) : null;
      const t1 = m.tier_1 != null ? Number(m.tier_1) : null;
      const hasAnyTier = t3 != null || t2 != null || t1 != null;

      if (hasAnyTier) {
        if (t3 != null && !hasDegree(owned, "III", 3)) return progVal >= t3;
        if (t2 != null && !hasDegree(owned, "II", 2)) return progVal >= t2;
        if (t1 != null && !hasDegree(owned, "I", 1)) return progVal >= t1;
        return false;
      }

      const maxTier = t1 || t2 || t3 || 0;
      if (maxTier > 0) return progVal >= maxTier;
      return Boolean(m.requestable_without_progress);
    }

    function showFeedback(text) {
      const el = document.getElementById("medals-feedback");
      if (!text) {
        el.style.display = "none";
        el.textContent = "";
        return;
      }
      el.textContent = text;
      el.style.display = "block";
    }

    function closeAllModals() {
      document.querySelectorAll(".portal-modal").forEach((m) => m.classList.remove("open"));
    }

    function renderHero() {
      const hero = medals.find((m) => String(m.code) === HERO_CODE);
      let points = 0;
      ownedMap.forEach((degs) => degs.forEach((d) => { points += degreePoints(d); }));
      const heroProg = Math.max(points, Number(progressMap.get(HERO_CODE) || 0));
      const pct = Math.min(100, Math.round((heroProg / HERO_GOAL) * 100));

      if (hero?.title) document.getElementById("hero-title").textContent = hero.title;
      if (hero?.image_path) document.getElementById("hero-icon").src = hero.image_path;
      document.getElementById("hero-points").textContent = `${heroProg} / ${HERO_GOAL} баллов`;
      document.getElementById("hero-bar").style.width = `${pct}%`;

      const heroReqBtn = document.getElementById("hero-request-btn");
      const canReqHero = hero
        ? canRequestMedal(hero, heroProg, ownedMap.get(HERO_CODE) || [])
        : heroProg >= HERO_GOAL;
      heroReqBtn.style.display = canReqHero ? "" : "none";
    }

    function renderMedalCard(m) {
      const code = String(m.code);
      const progVal = Number(progressMap.get(code) || 0);
      const ownedDegrees = ownedMap.get(code) || [];
      const owned = normalizeDegrees(ownedDegrees);
      const rules = rulesByMedal.get(code) || [];
      const canSelfReport = Boolean(m.self_reportable || rules.some((r) => r.is_self_report));
      const canRequest = canRequestMedal(m, progVal, ownedDegrees);
      const imgSrc = m.image_path || `./medals/${code}.png`;

      const t3 = m.tier_3 != null ? Number(m.tier_3) : null;
      const t2 = m.tier_2 != null ? Number(m.tier_2) : null;
      const t1 = m.tier_1 != null ? Number(m.tier_1) : null;
      const maxTier = t1 || t2 || t3 || 0;

      const pct = maxTier > 0
        ? Math.min(100, Math.max(0, Math.round((progVal / maxTier) * 100)))
        : (ownedDegrees.length ? 100 : 0);

      const hasDeg = (n, roman, num) => (n != null && progVal >= n) || hasDegree(owned, roman, num);
      const counterText = maxTier > 0
        ? `${progVal}/${maxTier}`
        : (ownedDegrees.length ? "1/1" : "0/1");

      const scaleMetaHtml = maxTier > 0
        ? `<div class="scale-meta-row">
             <div class="scale-ticks">
               <span class="${hasDeg(t3, "III", 3) ? "done" : ""}">3 степень</span>
               <span class="${hasDeg(t2, "II", 2) ? "done" : ""}">2 степень</span>
               <span class="${hasDeg(t1, "I", 1) ? "done" : ""}">1 степень</span>
             </div>
             <span class="scale-counter">${escapeHtml(counterText)}</span>
           </div>`
        : `<div class="scale-meta-row">
             <span>${ownedDegrees.length ? "Выдана" : "Нестепенная"}</span>
             <span class="scale-counter">${escapeHtml(counterText)}</span>
           </div>`;

      const reportBtn = canSelfReport
        ? `<button type="button" class="btn btn-sm" data-open-report="${escapeHtml(code)}">Отписать</button>`
        : "";
      const requestBtn = canRequest
        ? `<button type="button" class="subtab-btn btn-sm" data-open-request="${escapeHtml(code)}">Запросить</button>`
        : "";
      const editBtn = `<button type="button" class="subtab-btn btn-sm" data-edit-medal="${escapeHtml(code)}" style="display:none;">Править</button>`;

      return `
        <article class="mini-card medal-card-clean">
          <div>
            <img class="medal-card-img" src="${escapeHtml(imgSrc)}" alt="" onerror="this.src='./medals/3265.png'" />
            <div class="medal-card-title">${escapeHtml(m.title)}</div>
          </div>

          <div>
            <div class="scale-bar"><div class="scale-fill" style="width:${pct}%"></div></div>
            ${scaleMetaHtml}
          </div>

          <div class="medal-card-footer">
            ${reportBtn}
            ${requestBtn}
            ${editBtn}
          </div>
        </article>
      `;
    }

    function renderGrid() {
      const grid = document.getElementById("medals-grid");
      const baseList = medals.filter((m) => {
        if (String(m.code) === HERO_CODE) return false;
        if (m.group_key === "event_medals" || m.group_key === "archive_medals") return false;
        return activeGroup === "all" || m.group_key === activeGroup;
      });

      if (!baseList.length) {
        const msg = loadError
          ? `Не удалось загрузить медали: ${escapeHtml(loadError)}`
          : "В этой группе пока нет медалей.";
        grid.innerHTML = `<div class="mini-card muted">${msg}</div>`;
        window.syncMedalsEditorButtons?.();
        return;
      }

      if (activeGroup !== "all") {
        const label = GROUP_ORDER.find(([k]) => k === activeGroup)?.[1] || "Медали";
        grid.innerHTML = `
          <section>
            <h2 class="medal-section-title">${escapeHtml(label)}</h2>
            <div class="medal-grid">${baseList.map(renderMedalCard).join("")}</div>
          </section>
        `;
        window.syncMedalsEditorButtons?.();
        return;
      }

      const sections = [];
      const knownKeys = new Set(GROUP_ORDER.map(([k]) => k));

      for (const [key, label] of GROUP_ORDER) {
        const items = baseList.filter((m) => m.group_key === key);
        if (!items.length) continue;
        sections.push(`
          <section>
            <h2 class="medal-section-title">${escapeHtml(label)}</h2>
            <div class="medal-grid">${items.map(renderMedalCard).join("")}</div>
          </section>
        `);
      }

      const otherItems = baseList.filter((m) => !knownKeys.has(m.group_key));
      if (otherItems.length) {
        sections.push(`
          <section>
            <h2 class="medal-section-title">Другие</h2>
            <div class="medal-grid">${otherItems.map(renderMedalCard).join("")}</div>
          </section>
        `);
      }

      grid.innerHTML = sections.join("") || `<div class="medal-grid">${baseList.map(renderMedalCard).join("")}</div>`;
      window.syncMedalsEditorButtons?.();
    }

    function openReportModal(code) {
      activeMedalCode = String(code);
      const m = medals.find((x) => String(x.code) === activeMedalCode);

      closeAllModals();
      document.getElementById("report-modal-title").textContent = m?.title || "Медаль";
      document.getElementById("report-kind").value = m?.group_key === "resource_medals" ? "resources" : "medal_progress";
      document.getElementById("report-delta").value = "0";
      document.getElementById("report-summary").value = "";

      const rules = rulesByMedal.get(activeMedalCode) || [];
      const rulesBox = document.getElementById("report-rules-box");
      if (!rules.length) {
        rulesBox.innerHTML = '<div class="muted">Для этой медали правила не заданы — укажите прирост и описание вручную.</div>';
      } else {
        rulesBox.innerHTML = rules.map((r) => {
          const pts = Number(r.points || 0);
          const unit = r.unit || "шт.";
          return `
            <label class="rule-row">
              <input type="checkbox" class="medal-rule-chk" data-rule-id="${escapeHtml(r.id)}" data-points="${pts}" />
              <span><strong>${escapeHtml(r.label)}</strong> <span class="muted">(${pts} / ${escapeHtml(unit)})</span></span>
            </label>
          `;
        }).join("");

        rulesBox.querySelectorAll(".medal-rule-chk").forEach((chk) => {
          chk.addEventListener("change", () => {
            const sum = [...rulesBox.querySelectorAll(".medal-rule-chk:checked")]
              .reduce((acc, el) => acc + Number(el.dataset.points || 0), 0);
            document.getElementById("report-delta").value = String(sum);
          });
        });
      }

      document.getElementById("report-modal").classList.add("open");
    }

    function openRequestModal(code) {
      activeMedalCode = String(code);
      const m = medals.find((x) => String(x.code) === activeMedalCode);

      closeAllModals();
      document.getElementById("request-modal-title").textContent = m?.title || "Медаль";
      document.getElementById("request-kind").value = "medal";
      document.getElementById("request-target").value = activeMedalCode;
      document.getElementById("request-details").value = "";

      document.getElementById("request-modal").classList.add("open");
    }

    async function refreshUserStats() {
      if (!sb || !user) return;
      const [userMedalsRes, progressRes] = await Promise.all([
        sb.from("user_medals").select("medal_code,degree").eq("user_id", user.id),
        sb.from("medal_progress").select("medal_code,progress").eq("user_id", user.id)
      ]);
      ownedMap = new Map();
      (userMedalsRes.data || []).forEach((row) => {
        const key = String(row.medal_code);
        const arr = ownedMap.get(key) || [];
        if (row.degree) arr.push(row.degree);
        ownedMap.set(key, arr);
      });
      progressMap = new Map((progressRes.data || []).map((r) => [String(r.medal_code), Number(r.progress || 0)]));
    }

    async function loadCatalog() {
      loadError = "";
      const [medalsRes, rulesRes] = await Promise.all([
        sb.from("medals").select("*").order("code").limit(300),
        sb.from("medal_requirement_rules").select("*").limit(1000)
      ]);

      if (medalsRes.error) {
        throw new Error(`medals: ${medalsRes.error.message}`);
      }
      medals = medalsRes.data || [];

      rulesByMedal = new Map();
      if (rulesRes.error) {
        console.warn("medal_requirement_rules:", rulesRes.error.message);
        showFeedback(`Правила отписи временно недоступны (${rulesRes.error.message}). Ручной ввод в модалке работает.`);
      } else {
        (rulesRes.data || [])
          .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
          .forEach((r) => {
            const key = String(r.medal_code);
            const arr = rulesByMedal.get(key) || [];
            arr.push(r);
            rulesByMedal.set(key, arr);
          });
      }

      await refreshUserStats();
      renderHero();
      renderGrid();
      await window.initMedalsEditor?.(medals, rulesByMedal);
    }

    async function insertActivityLog(kind, summary, meta) {
      let { error } = await sb.from("activity_logs").insert({
        user_id: user.id,
        kind,
        summary,
        meta
      });
      if (error && /meta/i.test(error.message)) {
        ({ error } = await sb.from("activity_logs").insert({
          user_id: user.id,
          kind,
          summary
        }));
      }
      return error;
    }

    document.addEventListener("DOMContentLoaded", async () => {
      try {
        await initPortalPage("medals");
        sb = window.portal?.supabase;
        user = window.portal?.user;

        if (!sb) {
          throw new Error("Не найден клиент Supabase в app.js.");
        }

        await loadCatalog();

        if (!user) {
          showFeedback("Вы просматриваете каталог как гость. Войдите, чтобы отмечать требования и отправлять запросы.");
        }
      } catch (err) {
        console.error(err);
        loadError = err?.message || String(err);
        showFeedback(`Ошибка загрузки: ${loadError}`);
        renderHero();
        renderGrid();
      }

      document.addEventListener("portal:medals-updated", async () => {
        if (!sb) return;
        try {
          await loadCatalog();
          showFeedback("Каталог медалей обновлён.");
        } catch (err) {
          showFeedback(`Ошибка обновления: ${err?.message || err}`);
        }
      });

      document.getElementById("group-filter-tabs").addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-group]");
        if (!btn) return;
        activeGroup = btn.dataset.group;
        document.querySelectorAll("#group-filter-tabs .subtab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderGrid();
      });

      document.getElementById("hero-report-btn").addEventListener("click", () => openReportModal(HERO_CODE));
      document.getElementById("hero-request-btn").addEventListener("click", () => openRequestModal(HERO_CODE));

      document.addEventListener("click", (e) => {
        const reportBtn = e.target.closest("[data-open-report]");
        if (reportBtn) return openReportModal(reportBtn.dataset.openReport);

        const requestBtn = e.target.closest("[data-open-request]");
        if (requestBtn) return openRequestModal(requestBtn.dataset.openRequest);

        const closeBtn = e.target.closest("[data-close-modal]");
        if (closeBtn) {
          document.getElementById(closeBtn.dataset.closeModal)?.classList.remove("open");
          return;
        }

        if (e.target.classList.contains("portal-modal")) {
          e.target.classList.remove("open");
        }
      });

      document.getElementById("report-submit-btn").addEventListener("click", async () => {
        if (!user) return alert("Сначала войдите в аккаунт.");
        const selectedRules = [...document.querySelectorAll(".medal-rule-chk:checked")].map((el) => el.dataset.ruleId);
        const delta = Number(document.getElementById("report-delta").value || 0);
        const kind = document.getElementById("report-kind").value;
        const rawSummary = document.getElementById("report-summary").value.trim();
        const ruleNote = selectedRules.length ? ` [правила: ${selectedRules.join(", ")}]` : "";
        const summary = `[#${activeMedalCode}] ${rawSummary}${ruleNote} (+${delta})`.trim();
        const meta = { medal_code: activeMedalCode, delta, selected_rule_ids: selectedRules, requested_kind: kind };

        const error = await insertActivityLog(kind, summary, meta);
        if (error) return alert(`Ошибка отписи: ${error.message}`);
        closeAllModals();
        showFeedback(`Отпись по медали #${activeMedalCode} отправлена на проверку.`);
        await refreshUserStats();
        renderHero();
        renderGrid();
      });

      document.getElementById("request-submit-btn").addEventListener("click", async () => {
        if (!user) return alert("Сначала войдите в аккаунт.");
        const kind = document.getElementById("request-kind").value;
        const targetId = document.getElementById("request-target").value.trim() || activeMedalCode;
        const details = document.getElementById("request-details").value.trim();

        const { error } = await sb.from("requests").insert({
          user_id: user.id,
          kind,
          target_id: targetId,
          details
        });
        if (error) return alert(`Ошибка запроса: ${error.message}`);
        closeAllModals();
        showFeedback(`Запрос на выдачу (${targetId}) отправлен.`);
      });
    });
  </script>
</body>
</html>
