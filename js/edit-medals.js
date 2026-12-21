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
    .hero-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }

    .medals-toolbar {
      display: grid;
      gap: 12px;
      margin: 16px 0 12px;
    }
    .medals-stats-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
    }
    .stat-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .stat-pill {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      padding: 6px 12px;
      border-radius: 999px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      font-size: 0.88rem;
    }
    .stat-pill strong { color: var(--accent-dark); }
    .search-box {
      position: relative;
      flex: 1 1 260px;
      max-width: 380px;
    }
    .search-box input {
      width: 100%;
      padding-right: 34px;
      margin: 0;
    }
    .search-clear {
      position: absolute;
      right: 8px;
      top: 50%;
      transform: translateY(-50%);
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 1rem;
      cursor: pointer;
      display: none;
      padding: 2px 6px;
    }
    .search-clear.show { display: block; }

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
      gap: 4px;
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
    .medal-card-desc {
      margin-top: 6px;
      font-size: 0.82rem;
      color: var(--muted);
      line-height: 1.35;
    }
    .medal-badge {
      display: inline-block;
      margin-top: 6px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.74rem;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .medal-card-footer {
      display: flex;
      gap: 8px;
      justify-content: center;
      flex-wrap: wrap;
      min-height: 32px;
      align-items: center;
    }
    .quick-filters {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .medal-card-claimable {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent);
    }
    .search-mark {
      background: color-mix(in srgb, var(--accent) 28%, transparent);
      border-radius: 4px;
      padding: 0 2px;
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
      align-items: center;
      justify-content: space-between;
      padding: 9px 11px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--border);
      font-size: 0.9rem;
    }
    .rule-row-left {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      cursor: pointer;
      flex: 1 1 auto;
    }
    .rule-row-left input[type="checkbox"] { width: auto; margin: 3px 0 0; flex: 0 0 auto; }
    .medal-rule-qty {
      width: 68px;
      margin: 0;
      padding: 4px 6px;
      text-align: center;
      flex: 0 0 auto;
    }
    .report-total-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 12px;
      margin: 8px 0 12px;
      border-radius: 12px;
      background: var(--surface-soft);
      border: 1px solid var(--accent);
      font-weight: 700;
    }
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

    <section class="card medals-toolbar">
      <div class="medals-stats-row">
        <div class="stat-pills">
          <span class="stat-pill">Доступно к запросу: <strong id="stat-claimable">0</strong></span>
          <span class="stat-pill">Выдано: <strong id="stat-issued">0</strong></span>
          <span class="stat-pill">Ожидают выдачи: <strong id="stat-pending">0</strong></span>
        </div>
        <div class="search-box">
          <input id="medal-search" type="search" placeholder="Поиск по названию или условию..." autocomplete="off" />
          <button type="button" class="search-clear" id="medal-search-clear" aria-label="Очистить поиск">×</button>
        </div>
      </div>

      <div class="quick-filters" id="quick-filter-toggles">
        <button type="button" class="subtab-btn btn-sm" data-quick="claimable">Готовы к запросу</button>
        <button type="button" class="subtab-btn btn-sm" data-quick="owned">Мои медали</button>
        <button type="button" class="subtab-btn btn-sm" data-quick="self">Есть самоотпись</button>
      </div>
      <div class="subtabs" id="group-filter-tabs" style="margin:0;">
        <button type="button" class="subtab-btn active" data-group="all">Все</button>
        <button type="button" class="subtab-btn" data-group="team_medals">Командные</button>
        <button type="button" class="subtab-btn" data-group="island_medals">Островные</button>
        <button type="button" class="subtab-btn" data-group="resource_medals">Ресурсы</button>
        <button type="button" class="subtab-btn" data-group="req_step_medals">Требования (степ.)</button>
        <button type="button" class="subtab-btn" data-group="non_degree">Нестепенные</button>
        <button type="button" class="subtab-btn" data-group="squad_medals">Отрядные</button>
        <button type="button" class="subtab-btn" data-group="merit_medals">За заслуги</button>
        <button type="button" class="subtab-btn" data-group="event_medals">Ивенты</button>
        <button type="button" class="subtab-btn" data-group="archive_medals">Архив</button>
      </div>
    </section>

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

      <div class="muted" style="margin-bottom:6px;">Отметьте выполненные пункты и укажите количество:</div>
      <div id="report-rules-box" class="rules-list"></div>

      <div class="report-total-bar">
        <span>Итого к начислению:</span>
        <span id="report-delta-label">+0</span>
      </div>
      <div class="muted" id="report-tier-hint" style="font-size:0.84rem;margin:-4px 0 10px;"></div>
      <input id="report-delta" type="hidden" value="0" />
      <input id="report-kind" type="hidden" value="medal_progress" />

      <label for="report-proof-link">Ссылка на скриншот или отчёт</label>
      <input id="report-proof-link" type="url" placeholder="https://..." />

      <label for="report-summary">Комментарий</label>
      <textarea id="report-summary" rows="3" placeholder="Кратко: что выполнено"></textarea>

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
      ["non_degree", "Нестепенные"],
      ["squad_medals", "Отрядные"],
      ["merit_medals", "За заслуги перед племенем"],
      ["event_medals", "Ивенты"],
      ["archive_medals", "Архив"]
    ];

    const state = {
      sb: null,
      user: null,
      medals: [],
      progressMap: new Map(),
      ownedMap: new Map(),
      rulesByMedal: new Map(),
      sectionSettings: (typeof window.getMedalSectionSettings === "function" ? window.getMedalSectionSettings() : {}),
      pendingRequestsCount: 0,
      activeGroup: "all",
      quickFilter: "",
      searchQuery: "",
      activeMedalCode: null,
      loadError: "",
      isReloading: false
    };

    function safeEscapeHtml(value) {
      if (typeof escapeHtml === "function") return escapeHtml(value);
      return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function highlightText(text, query) {
      const raw = String(text ?? "");
      const q = String(query || "").trim();
      if (!q) return safeEscapeHtml(raw);
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(${escaped})`, "gi");
      return safeEscapeHtml(raw).replace(re, `<mark class="search-mark">$1</mark>`);
    }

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
      if (m.group_key === "archive_medals" || m.is_archived) return false;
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
      if (!el) return;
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

    function syncEditorUi() {
      window.syncMedalsEditorButtons?.();
    }

    function updateStats() {
      let claimable = 0;
      let issued = 0;

      state.medals.forEach((m) => {
        const code = String(m.code);
        if (code === HERO_CODE) return;
        const owned = state.ownedMap.get(code) || [];
        if (owned.length) issued += 1;
        const prog = Number(state.progressMap.get(code) || 0);
        if (canRequestMedal(m, prog, owned)) claimable += 1;
      });

      document.getElementById("stat-claimable").textContent = String(claimable);
      document.getElementById("stat-issued").textContent = String(issued);
      document.getElementById("stat-pending").textContent = String(state.pendingRequestsCount || 0);
    }

    function renderHero() {
      const hero = state.medals.find((m) => String(m.code) === HERO_CODE);
      let points = 0;
      state.ownedMap.forEach((degs) => degs.forEach((d) => { points += degreePoints(d); }));
      const heroProg = Math.max(points, Number(state.progressMap.get(HERO_CODE) || 0));
      const pct = Math.min(100, Math.round((heroProg / HERO_GOAL) * 100));

      if (hero?.title) document.getElementById("hero-title").textContent = hero.title;
      if (hero?.image_path) document.getElementById("hero-icon").src = hero.image_path;
      document.getElementById("hero-points").textContent = `${heroProg} / ${HERO_GOAL} баллов`;
      document.getElementById("hero-bar").style.width = `${pct}%`;

      const heroReqBtn = document.getElementById("hero-request-btn");
      const canReqHero = hero
        ? canRequestMedal(hero, heroProg, state.ownedMap.get(HERO_CODE) || [])
        : heroProg >= HERO_GOAL;
      heroReqBtn.style.display = canReqHero ? "" : "none";
    }

    function renderMedalCard(m) {
      const code = String(m.code);
      const progVal = Number(state.progressMap.get(code) || 0);
      const ownedDegrees = state.ownedMap.get(code) || [];
      const owned = normalizeDegrees(ownedDegrees);
      const rules = state.rulesByMedal.get(code) || [];
      const isArchive = m.group_key === "archive_medals" || Boolean(m.is_archived);
      const canSelfReport = !isArchive && Boolean(m.self_reportable || rules.some((r) => r.is_self_report));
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
               <span class="${hasDeg(t3, "III", 3) ? "done" : ""}">III ст.</span>
               <span class="${hasDeg(t2, "II", 2) ? "done" : ""}">II ст.</span>
               <span class="${hasDeg(t1, "I", 1) ? "done" : ""}">I ст.</span>
             </div>
             <span class="scale-counter">${safeEscapeHtml(counterText)}</span>
           </div>`
        : `<div class="scale-meta-row">
             <span>${ownedDegrees.length ? "Выдана" : "Нестепенная"}</span>
             <span class="scale-counter">${safeEscapeHtml(counterText)}</span>
           </div>`;

      const officerBadge = isArchive
        ? `<span class="medal-badge">Архив · не выдаётся</span>`
        : !canSelfReport
          ? `<span class="medal-badge">Ведёт командир / глава</span>`
          : "";

      const reportBtn = canSelfReport
        ? `<button type="button" class="btn btn-sm" data-open-report="${safeEscapeHtml(code)}">Отписать</button>`
        : "";
      const requestBtn = canRequest
        ? `<button type="button" class="subtab-btn btn-sm" data-open-request="${safeEscapeHtml(code)}">Запросить</button>`
        : "";
      const editBtn = `<button type="button" class="subtab-btn btn-sm" data-edit-medal="${safeEscapeHtml(code)}" style="display:none;">Править</button>`;

      const claimCls = canRequest ? " medal-card-claimable" : "";
      const titleHtml = highlightText(m.title, state.searchQuery);
      const descHtml = m.description ? highlightText(m.description, state.searchQuery) : "";
      return `
        <article class="mini-card medal-card-clean${claimCls}" data-medal-code="${safeEscapeHtml(code)}">
          <div>
            <img class="medal-card-img" src="${safeEscapeHtml(imgSrc)}" alt="" onerror="this.src='./medals/3265.png'" />
            <div class="medal-card-title">${titleHtml}</div>
            ${m.description ? `<div class="medal-card-desc">${descHtml}</div>` : ""}
            ${officerBadge}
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

    function matchesSearch(m, query) {
      if (!query) return true;
      const code = String(m.code || "");
      const rulesText = (state.rulesByMedal.get(code) || []).map((r) => r.label || "").join(" ");
      const hay = `${code} ${m.title || ""} ${m.description || ""} ${m.group_key || ""} ${rulesText}`.toLowerCase();
      return hay.includes(query);
    }

    function isSectionVisible(key) {
      const cfg = state.sectionSettings?.[key];
      return cfg ? cfg.visible !== false : true;
    }

    function isChipVisible(key) {
      const cfg = state.sectionSettings?.[key];
      if (!cfg) return true;
      return cfg.visible !== false && cfg.showInChips !== false;
    }

    function renderChips() {
      const box = document.getElementById("group-filter-tabs");
      if (!box) return;
      const isEditor = typeof window.isEditMode === "function" && window.isEditMode();
      const chips = [
        `<button type="button" class="subtab-btn ${state.activeGroup === "all" ? "active" : ""}" data-group="all">Все</button>`
      ];
      for (const [key, label] of GROUP_ORDER) {
        if (!isEditor && !isChipVisible(key)) continue;
        const hiddenTag = isEditor && !isChipVisible(key) ? " · скрыт" : "";
        chips.push(
          `<button type="button" class="subtab-btn ${state.activeGroup === key ? "active" : ""}" data-group="${safeEscapeHtml(key)}">${safeEscapeHtml(label + hiddenTag)}</button>`
        );
      }
      box.innerHTML = chips.join("");
    }

    function renderGrid() {
      renderChips();
      const grid = document.getElementById("medals-grid");
      const q = state.searchQuery.trim().toLowerCase();
      const isEditor = typeof window.isEditMode === "function" && window.isEditMode();

      const baseList = state.medals.filter((m) => {
        if (String(m.code) === HERO_CODE) return false;
        if (!isEditor && !isSectionVisible(m.group_key)) return false;
        const groupMatch = state.activeGroup === "all" || m.group_key === state.activeGroup;
        if (!groupMatch) return false;
        const code = String(m.code);
        const owned = state.ownedMap.get(code) || [];
        const prog = Number(state.progressMap.get(code) || 0);
        const rules = state.rulesByMedal.get(code) || [];
        const isArchive = m.group_key === "archive_medals" || Boolean(m.is_archived);
        const canSelf = !isArchive && Boolean(m.self_reportable || rules.some((r) => r.is_self_report));
        if (state.quickFilter === "claimable" && !canRequestMedal(m, prog, owned)) return false;
        if (state.quickFilter === "owned" && !owned.length) return false;
        if (state.quickFilter === "self" && !canSelf) return false;
        return matchesSearch(m, q);
      });

      if (!baseList.length) {
        const msg = state.loadError
          ? `Не удалось загрузить медали: ${safeEscapeHtml(state.loadError)}`
          : q
            ? `По запросу «${safeEscapeHtml(state.searchQuery)}» ничего не найдено.`
            : "В этой группе пока нет медалей.";
        grid.innerHTML = `<div class="mini-card muted">${msg}</div>`;
        syncEditorUi();
        return;
      }

      if (state.activeGroup !== "all") {
        const label = GROUP_ORDER.find(([k]) => k === state.activeGroup)?.[1] || "Медали";
        const badge = isEditor && !isSectionVisible(state.activeGroup) ? " (скрыт)" : "";
        grid.innerHTML = `
          <section>
            <h2 class="medal-section-title">${safeEscapeHtml(label + badge)}</h2>
            <div class="medal-grid">${baseList.map(renderMedalCard).join("")}</div>
          </section>
        `;
        syncEditorUi();
        return;
      }

      const sections = [];
      const knownKeys = new Set(GROUP_ORDER.map(([k]) => k));

      for (const [key, label] of GROUP_ORDER) {
        if (!isEditor && !isSectionVisible(key)) continue;
        const items = baseList.filter((m) => m.group_key === key);
        if (!items.length) continue;
        const badge = isEditor && !isSectionVisible(key) ? " (скрыт)" : "";
        sections.push(`
          <section>
            <h2 class="medal-section-title">${safeEscapeHtml(label + badge)}</h2>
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
      syncEditorUi();
    }

    function recalcReportDelta() {
      const rulesBox = document.getElementById("report-rules-box");
      const total = [...rulesBox.querySelectorAll(".medal-rule-chk:checked")].reduce((sum, chk) => {
        const row = chk.closest(".rule-row");
        const qtyInput = row?.querySelector(".medal-rule-qty");
        const qty = Math.max(0.5, Number(qtyInput?.value || 1));
        return sum + Number(chk.dataset.points || 0) * qty;
      }, 0);

      const rounded = Math.round(total * 100) / 100;
      document.getElementById("report-delta").value = String(rounded);
      document.getElementById("report-delta-label").textContent = `+${rounded}`;
      const hintEl = document.getElementById("report-tier-hint");
      const m = state.medals.find((x) => String(x.code) === String(state.activeMedalCode));
      if (hintEl && m) {
        const curProg = Number(state.progressMap.get(String(m.code)) || 0) + rounded;
        const tiers = [
          ["III ст.", m.tier_3],
          ["II ст.", m.tier_2],
          ["I ст.", m.tier_1]
        ].filter(([, v]) => v != null && Number(v) > 0);
        if (tiers.length) {
          const nextTier = tiers.find(([, v]) => curProg < Number(v));
          hintEl.textContent = nextTier
            ? `После начисления будет ~${curProg}. До ${nextTier[0]} не хватает ${Math.max(0, Number(nextTier[1]) - curProg)}.`
            : `После начисления будет ~${curProg} — все пороги достигнуты.`;
        } else {
          hintEl.textContent = "";
        }
      }
    }

    function openReportModal(code) {
      state.activeMedalCode = String(code);
      const m = state.medals.find((x) => String(x.code) === state.activeMedalCode);

      closeAllModals();
      document.getElementById("report-modal-title").textContent = m?.title || "Медаль";
      document.getElementById("report-kind").value = m?.group_key === "resource_medals" ? "resources" : "medal_progress";
      document.getElementById("report-delta").value = "0";
      document.getElementById("report-delta-label").textContent = "+0";
      document.getElementById("report-proof-link").value = "";
      document.getElementById("report-summary").value = "";

      const rules = state.rulesByMedal.get(state.activeMedalCode) || [];
      const rulesBox = document.getElementById("report-rules-box");
      if (!rules.length) {
        rulesBox.innerHTML = '<div class="muted">Для этой медали правила не заданы — укажите ссылку и комментарий.</div>';
      } else {
        rulesBox.innerHTML = rules.map((r) => {
          const pts = Number(r.points || 0);
          const unit = r.unit || "шт.";
          return `
            <div class="rule-row">
              <label class="rule-row-left">
                <input type="checkbox" class="medal-rule-chk" data-rule-id="${safeEscapeHtml(r.id)}" data-points="${pts}" />
                <span><strong>${safeEscapeHtml(r.label)}</strong> <span class="muted">(${pts} / ${safeEscapeHtml(unit)})</span></span>
              </label>
              <input type="number" class="medal-rule-qty" min="0.5" step="0.5" value="1" aria-label="Количество" />
            </div>
          `;
        }).join("");

        rulesBox.querySelectorAll(".medal-rule-chk").forEach((chk) => {
          chk.addEventListener("change", recalcReportDelta);
        });
        rulesBox.querySelectorAll(".medal-rule-qty").forEach((inp) => {
          inp.addEventListener("input", recalcReportDelta);
        });
      }

      document.getElementById("report-modal").classList.add("open");
    }

    function openRequestModal(code) {
      state.activeMedalCode = String(code);
      const m = state.medals.find((x) => String(x.code) === state.activeMedalCode);

      closeAllModals();
      document.getElementById("request-modal-title").textContent = m?.title || "Медаль";
      document.getElementById("request-kind").value = "medal";
      document.getElementById("request-target").value = state.activeMedalCode;
      document.getElementById("request-details").value = "";

      document.getElementById("request-modal").classList.add("open");
    }

    async function refreshUserStats() {
      if (!state.sb || !state.user) return;
      const [userMedalsRes, progressRes, pendingRes] = await Promise.all([
        state.sb.from("user_medals").select("medal_code,degree").eq("user_id", state.user.id),
        state.sb.from("medal_progress").select("medal_code,progress").eq("user_id", state.user.id),
        state.sb.from("requests").select("id", { count: "exact", head: true }).eq("user_id", state.user.id).eq("status", "pending")
      ]);
      state.ownedMap = new Map();
      (userMedalsRes.data || []).forEach((row) => {
        const key = String(row.medal_code);
        const arr = state.ownedMap.get(key) || [];
        if (row.degree) arr.push(row.degree);
        state.ownedMap.set(key, arr);
      });
      state.progressMap = new Map(
        (progressRes.data || []).map((r) => [String(r.medal_code), Number(r.progress || 0)])
      );
      state.pendingRequestsCount = pendingRes.error ? 0 : Number(pendingRes.count || 0);
    }

    async function loadCatalog(notifyEditor = true) {
      if (!state.sb || state.isReloading) return;
      state.isReloading = true;
      state.loadError = "";

      try {
        const [medalsRes, rulesRes] = await Promise.all([
          state.sb.from("medals").select("*").order("code").limit(300),
          state.sb.from("medal_requirement_rules").select("*").limit(1000)
        ]);

        if (medalsRes.error) {
          throw new Error(`medals: ${medalsRes.error.message}`);
        }
        state.medals = medalsRes.data || [];

        state.rulesByMedal = new Map();
        if (rulesRes.error) {
          console.warn("medal_requirement_rules:", rulesRes.error.message);
          showFeedback(`Правила отписи временно недоступны (${rulesRes.error.message}). Ручной комментарий работает.`);
        } else {
          (rulesRes.data || [])
            .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
            .forEach((r) => {
              const key = String(r.medal_code);
              const arr = state.rulesByMedal.get(key) || [];
              arr.push(r);
              state.rulesByMedal.set(key, arr);
            });
        }

        await refreshUserStats();
        renderHero();
        updateStats();
        renderGrid();
        if (notifyEditor) {
          await window.initMedalsEditor?.(state.medals, state.rulesByMedal);
        } else {
          syncEditorUi();
        }
      } finally {
        state.isReloading = false;
      }
    }

    async function insertActivityLog(kind, summary, meta) {
      let { error } = await state.sb.from("activity_logs").insert({
        user_id: state.user.id,
        kind,
        summary,
        meta
      });
      if (error && /meta/i.test(error.message)) {
        ({ error } = await state.sb.from("activity_logs").insert({
          user_id: state.user.id,
          kind,
          summary
        }));
      }
      return error;
    }

    function bindEvents() {
      document.addEventListener("portal:medals-updated", async () => {
        if (!state.sb) return;
        try {
          await loadCatalog(false);
          showFeedback("Каталог медалей обновлён.");
        } catch (err) {
          showFeedback(`Ошибка обновления: ${err?.message || err}`);
        }
      });

      document.addEventListener("portal:edit-mode-change", () => { syncEditorUi(); renderGrid(); });
      document.addEventListener("portal:sections-updated", (e) => { state.sectionSettings = e.detail || {}; renderGrid(); });

      document.getElementById("quick-filter-toggles")?.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-quick]");
        if (!btn) return;
        const qk = btn.dataset.quick;
        state.quickFilter = state.quickFilter === qk ? "" : qk;
        document.querySelectorAll("#quick-filter-toggles .subtab-btn")
          .forEach((b) => b.classList.toggle("active", b.dataset.quick === state.quickFilter));
        renderGrid();
      });

      document.getElementById("group-filter-tabs").addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-group]");
        if (!btn) return;
        state.activeGroup = btn.dataset.group;
        document.querySelectorAll("#group-filter-tabs .subtab-btn")
          .forEach((b) => b.classList.toggle("active", b === btn));
        renderGrid();
      });

      const searchInput = document.getElementById("medal-search");
      const searchClear = document.getElementById("medal-search-clear");
      searchInput.addEventListener("input", () => {
        state.searchQuery = searchInput.value;
        searchClear.classList.toggle("show", Boolean(state.searchQuery.trim()));
        renderGrid();
      });
      searchClear.addEventListener("click", () => {
        searchInput.value = "";
        state.searchQuery = "";
        searchClear.classList.remove("show");
        renderGrid();
        searchInput.focus();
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
        if (!state.user) return alert("Сначала войдите в аккаунт.");

        const selectedItems = [...document.querySelectorAll(".medal-rule-chk:checked")].map((el) => {
          const row = el.closest(".rule-row");
          const qty = Math.max(0.5, Number(row?.querySelector(".medal-rule-qty")?.value || 1));
          return {
            rule_id: el.dataset.ruleId,
            points: Number(el.dataset.points || 0),
            qty
          };
        });

        const delta = Number(document.getElementById("report-delta").value || 0);
        const kind = document.getElementById("report-kind").value;
        const proofLink = document.getElementById("report-proof-link").value.trim();
        const rawSummary = document.getElementById("report-summary").value.trim();

        const ruleNote = selectedItems.length
          ? ` [пункты: ${selectedItems.map((i) => `${i.rule_id}×${i.qty}`).join(", ")}]`
          : "";
        const proofNote = proofLink ? ` | ${proofLink}` : "";
        const summary = `[#${state.activeMedalCode}] ${rawSummary}${proofNote}${ruleNote} (+${delta})`.trim();
        const meta = {
          medal_code: state.activeMedalCode,
          delta,
          selected_items: selectedItems,
          proof_link: proofLink || null,
          requested_kind: kind
        };

        let { error } = await state.sb.from("medal_progress_logs").insert({
          user_id: state.user.id,
          medal_code: state.activeMedalCode,
          delta,
          selected_rule_ids: selectedItems.map((i) => i.rule_id),
          proof_url: proofLink || null,
          comment: rawSummary || null,
          status: "pending"
        });
        if (error) {
          error = await insertActivityLog(kind, summary, meta);
        }
        if (error) return alert(`Ошибка отписи: ${error.message}`);
        closeAllModals();
        showFeedback(`Отпись по медали #${state.activeMedalCode} отправлена на проверку.`);
        await refreshUserStats();
        renderHero();
        updateStats();
        renderGrid();
      });

      document.getElementById("request-submit-btn").addEventListener("click", async () => {
        if (!state.user) return alert("Сначала войдите в аккаунт.");
        const kind = document.getElementById("request-kind").value;
        const targetId = document.getElementById("request-target").value.trim() || state.activeMedalCode;
        const details = document.getElementById("request-details").value.trim();

        const { error } = await state.sb.from("requests").insert({
          user_id: state.user.id,
          kind,
          target_id: targetId,
          details
        });
        if (error) return alert(`Ошибка запроса: ${error.message}`);
        closeAllModals();
        showFeedback(`Запрос на выдачу (${targetId}) отправлен.`);
        await refreshUserStats();
        updateStats();
      });
    }

    document.addEventListener("DOMContentLoaded", async () => {
      bindEvents();
      try {
        if (typeof initPortalPage === "function") {
          await initPortalPage("medals");
        }
        state.sb = window.portal?.supabase || null;
        state.user = window.portal?.user || null;

        if (!state.sb) {
          throw new Error("Не найден клиент Supabase в app.js.");
        }

        await loadCatalog(true);

        if (!state.user) {
          showFeedback("Вы просматриваете каталог как гость. Войдите, чтобы отмечать требования и отправлять запросы.");
        }
      } catch (err) {
        console.error(err);
        state.loadError = err?.message || String(err);
        showFeedback(`Ошибка загрузки: ${state.loadError}`);
        renderHero();
        updateStats();
        renderGrid();
      }
    });
  </script>
</body>
</html>
