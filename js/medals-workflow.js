import { sbRest, esc } from "./db.js";

export const MEDAL_SECTION_TITLES = {
  command: "Командные",
  island: "Островные",
  resource: "Ресурсы",
  requirements: "Требования",
  squad_work: "Работа в отрядах",
  squad: "Работа в отрядах",
  merit: "Заслуги",
};

export function normalizeUniqueItemKeys(rawIds) {
  const list = Array.isArray(rawIds)
    ? rawIds
    : String(rawIds || "")
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
  return [...new Set(list)];
}

export async function loadMedalRules(medalCode) {
  if (!medalCode) return [];
  const rows = await sbRest(
    `medal_requirement_rules?medal_code=eq.${encodeURIComponent(medalCode)}&order=sort_order.asc`
  ).catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

export async function loadMedalSectionsMap() {
  const rows = await sbRest(
    "medal_section_settings?select=section_key,title,description,is_visible,sort_order&order=sort_order.asc,title.asc"
  ).catch(() => []);

  const map = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.section_key) continue;
    map.set(String(row.section_key), {
      key: String(row.section_key),
      title: String(row.title || row.section_key),
      description: row.description || "",
      isVisible: row.is_visible !== false,
      sortOrder: Number(row.sort_order ?? 0),
    });
  }
  return map;
}

export function formatMedalRule(rule) {
  const label = String(rule?.label || "").trim();
  if (!label) return "";
  if (rule?.is_range && (rule.points_min != null || rule.points_max != null)) {
    return `${label} (${rule.points_min ?? "?"}–${rule.points_max ?? "?"} б.)`;
  }
  if (rule?.points != null && Number(rule.points) !== 0 && !/—\s*[0-9]/.test(label)) {
    return `${label} — ${rule.points} б.`;
  }
  return label;
}

export async function registerUniqueMedalItems({ profileId, medalSlug, itemKeys, sourceLogId = null }) {
  const keys = normalizeUniqueItemKeys(itemKeys);
  if (!profileId || !medalSlug || !keys.length) return { inserted: [], duplicates: [] };

  const existingRows = await sbRest(
    `medal_unique_items?profile_id=eq.${encodeURIComponent(String(profileId))}` +
      `&medal_slug=eq.${encodeURIComponent(String(medalSlug))}` +
      `&is_voided=eq.false&select=item_key`
  ).catch(() => []);

  const existingSet = new Set((Array.isArray(existingRows) ? existingRows : []).map((r) => String(r.item_key)));
  const duplicates = keys.filter((k) => existingSet.has(k));
  const fresh = keys.filter((k) => !existingSet.has(k));

  if (fresh.length) {
    await sbRest("medal_unique_items", {
      method: "POST",
      body: fresh.map((item_key) => ({
        profile_id: String(profileId),
        medal_slug: String(medalSlug),
        item_key,
        source_log_id: sourceLogId,
        is_voided: false,
      })),
    });
  }

  return { inserted: fresh, duplicates };
}

export async function voidUniqueMedalItemsByLog(sourceLogId) {
  if (!sourceLogId) return;
  await sbRest(`medal_unique_items?source_log_id=eq.${encodeURIComponent(String(sourceLogId))}`, {
    method: "PATCH",
    body: { is_voided: true },
  }).catch(() => {});
}

export async function submitMedalRequest({
  profile,
  medal,
  proof,
  comment = "",
  targetId = null,
  uniqueKeys = [],
  qty = 1,
  requireTargetIdFromRules = true,
}) {
  if (!profile?.id || !medal?.slug) {
    throw new Error("Не хватает данных профиля или медали.");
  }

  const rules = await loadMedalRules(medal.slug);
  const needsTarget = requireTargetIdFromRules && rules.some((r) => Boolean(r.requires_target_id));
  const cleanTarget = String(targetId || "").trim();

  if (needsTarget && !cleanTarget) {
    throw new Error("Для этой медали обязательно укажите ID / цель (requires_target_id).");
  }

  await sbRest("medal_requests", {
    method: "POST",
    body: {
      profile_id: profile.id,
      medal_code: medal.slug,
      target_id: cleanTarget || (profile.catwar_id ? `cw:${profile.catwar_id}` : null),
      proof,
      status: "pending",
    },
  });

  const createdLogs = await sbRest("medal_activity_logs", {
    method: "POST",
    prefer: "return=representation",
    body: {
      profile_id: String(profile.id),
      medal_key: medal.slug,
      activity_type: "medal_request",
      cat_ids_raw: proof,
      qty: Number(qty) || 1,
      points: 0,
      comment: `[ЗАПРОС МЕДАЛИ: ${medal.title || medal.slug}] ${comment || proof}`,
      status: "active",
      review_state: "pending_request",
    },
  }).catch(() => []);

  const logId = Array.isArray(createdLogs) && createdLogs[0]?.id ? createdLogs[0].id : null;
  const dedup = await registerUniqueMedalItems({
    profileId: profile.id,
    medalSlug: medal.slug,
    itemKeys: uniqueKeys,
    sourceLogId: logId,
  }).catch(() => ({ inserted: [], duplicates: [] }));

  return { logId, dedup };
}

function catwarHref(catwarId) {
  const digits = String(catwarId ?? "").replace(/\D+/g, "");
  return digits ? `https://catwar.su/cat${digits}` : "";
}

function renderRequesterLink(prof) {
  const nick = prof?.nickname || "Игрок";
  const cwid = prof?.catwar_id || "";
  const href = catwarHref(cwid);
  const idPart = href
    ? `<a class="muted mono id-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">#${esc(cwid)}</a>`
    : `<span class="muted mono">#${esc(cwid || "—")}</span>`;
  return `<strong>${esc(nick)}</strong> ${idPart}`;
}

export async function renderMedalRequestsQueue({
  container,
  reviewerLabel,
  onNotice,
  onAfterAction,
}) {
  if (!container) return;

  const [reqRows, logsRows, profilesRows, catalogRows, progressRows, rulesRows, uniqueRows] = await Promise.all([
    sbRest("medal_requests?status=eq.pending&order=created_at.desc&limit=300").catch(() => []),
    sbRest("medal_activity_logs?order=created_at.desc&limit=500").catch(() => []),
    sbRest("profiles?select=id,catwar_id,nickname,role&limit=500").catch(() => []),
    sbRest("medals_catalog?select=slug,title,category,medal_ids,icon_id").catch(() => []),
    sbRest("medal_progress?select=profile_id,medal_code,points,awarded&limit=1000").catch(() => []),
    sbRest("medal_requirement_rules?order=sort_order.asc&limit=1000").catch(() => []),
    sbRest("medal_unique_items?is_voided=eq.false&order=created_at.desc&limit=2000").catch(() => []),
  ]);

  const requests = Array.isArray(reqRows) ? reqRows : [];
  if (!requests.length) {
    container.innerHTML = `<div class="muted mono">Ожидающих запросов на выдачу медалей нет.</div>`;
    return;
  }

  const profileById = new Map((Array.isArray(profilesRows) ? profilesRows : []).map((p) => [String(p.id), p]));
  const catalogBySlug = new Map((Array.isArray(catalogRows) ? catalogRows : []).map((m) => [String(m.slug), m]));
  const progressMap = new Map(
    (Array.isArray(progressRows) ? progressRows : []).map((pr) => [`${pr.profile_id}::${pr.medal_code}`, pr])
  );
  const rulesByCode = new Map();
  for (const rule of Array.isArray(rulesRows) ? rulesRows : []) {
    const key = String(rule.medal_code);
    if (!rulesByCode.has(key)) rulesByCode.set(key, []);
    rulesByCode.get(key).push(rule);
  }
  const uniqueByPair = new Map();
  for (const item of Array.isArray(uniqueRows) ? uniqueRows : []) {
    const key = `${item.profile_id}::${item.medal_slug}`;
    if (!uniqueByPair.has(key)) uniqueByPair.set(key, []);
    uniqueByPair.get(key).push(String(item.item_key));
  }
  const allLogs = Array.isArray(logsRows) ? logsRows : [];

  container.innerHTML = requests.map((req) => {
    const prof = profileById.get(String(req.profile_id)) || {};
    const med = catalogBySlug.get(String(req.medal_code)) || {};
    const prog = progressMap.get(`${req.profile_id}::${req.medal_code}`);
    const rules = rulesByCode.get(String(req.medal_code)) || [];
    const uniqueKeys = [...new Set(uniqueByPair.get(`${req.profile_id}::${req.medal_code}`) || [])];

    const firstId = String(med.icon_id || med.medal_ids || "").split(/[,;\s]+/).find(Boolean) || "";
    const iconUrl = firstId ? `./medals/${encodeURIComponent(firstId)}.png` : "";
    const title = med.title || req.medal_code;

    const history = allLogs.filter(
      (h) => String(h.profile_id) === String(req.profile_id) && String(h.medal_key) === String(req.medal_code)
    );

    const rulesHtml = rules.length
      ? `
        <div class="req-history-row">
          <div><strong>Правила медали</strong></div>
          <ul style="margin:4px 0 0 18px;padding:0;">
            ${rules.map((rl) => `<li>${esc(formatMedalRule(rl))}${rl.requires_target_id ? ' <span class="muted mono">(нужен ID)</span>' : ""}</li>`).join("")}
          </ul>
        </div>
      `
      : "";

    const uniqueHtml = uniqueKeys.length
      ? `
        <div class="req-history-row">
          <div><strong>Засчитанные уникальные ID (${uniqueKeys.length})</strong></div>
          <div class="mono">${esc(uniqueKeys.join(", "))}</div>
        </div>
      `
      : "";

    const historyHtml = history.map((h) => {
      const dt = h.created_at ? new Date(h.created_at).toLocaleString("ru-RU") : "";
      return `
        <div class="req-history-row">
          <div>
            <strong>${esc(h.activity_type)}</strong> · <span class="mono">${esc(h.points ?? 0)} б.</span>
            ${dt ? `<span class="muted mono"> · ${esc(dt)}</span>` : ""}
          </div>
          <div class="mono" style="white-space:pre-wrap;">${esc(h.comment || h.cat_ids_raw || "—")}</div>
        </div>
      `;
    }).join("");

    return `
      <article class="req-card" data-id="${esc(req.id)}">
        <div class="req-card-head js-toggle-req">
          <div class="req-medal-ident">
            ${iconUrl ? `<img class="req-medal-icon" src="${esc(iconUrl)}" alt="${esc(title)}" onerror="this.style.display='none'" />` : ""}
            <div>
              <div>
                <strong>${esc(title)}</strong>
                <span class="badge badge-aqua">pending</span>
                ${prog ? `<span class="badge">${esc(prog.points ?? 0)} б.</span>` : ""}
              </div>
              <div style="font-size:13px;">
                Запросил: ${renderRequesterLink(prof)}
                ${req.target_id ? `<span class="muted mono"> · цель: ${esc(req.target_id)}</span>` : ""}
                <span class="muted mono" style="font-size:11px;"> · история (${history.length})</span>
              </div>
            </div>
          </div>
          <div class="queue-actions">
            <button type="button" class="btn btn-aqua btn-sm js-award-req"
              data-id="${esc(req.id)}"
              data-profile="${esc(req.profile_id)}"
              data-code="${esc(req.medal_code)}"
              data-points="${esc(prog?.points ?? 0)}">Выдать</button>
            <button type="button" class="btn btn-ghost btn-sm js-reject-req"
              data-id="${esc(req.id)}">Отклонить</button>
          </div>
        </div>
        <div class="req-history">
          <div class="req-history-row">
            <div><strong>Заявка</strong></div>
            <div class="mono" style="white-space:pre-wrap;">${esc(req.proof || "Без комментария")}</div>
          </div>
          ${rulesHtml}
          ${uniqueHtml}
          ${historyHtml || `<div class="muted mono">Дополнительных отписей по этой медали нет.</div>`}
        </div>
      </article>
    `;
  }).join("");

  container.querySelectorAll(".js-toggle-req").forEach((head) => {
    head.addEventListener("click", () => head.closest(".req-card")?.classList.toggle("is-open"));
  });

  container.querySelectorAll(".js-award-req").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      try {
        const reqId = btn.dataset.id;
        const profileId = String(btn.dataset.profile);
        const medalCode = String(btn.dataset.code);
        const points = Number(btn.dataset.points || 0);

        await sbRest("medal_progress?on_conflict=profile_id,medal_code", {
          method: "POST",
          prefer: "resolution=merge-duplicates,return=representation",
          body: {
            profile_id: profileId,
            medal_code: medalCode,
            points,
            awarded: true,
          },
        });

        await sbRest(`medal_requests?id=eq.${encodeURIComponent(reqId)}`, {
          method: "PATCH",
          body: { status: "approved" },
        });

        await sbRest(
          `medal_requests?profile_id=eq.${encodeURIComponent(profileId)}&medal_code=eq.${encodeURIComponent(medalCode)}&status=eq.pending`,
          { method: "PATCH", body: { status: "cancelled" } }
        ).catch(() => {});

        onNotice?.(`Медаль выдана (${reviewerLabel}).`, "is-ok");
        await onAfterAction?.();
      } catch (err) {
        onNotice?.(err.message, "is-bad");
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll(".js-reject-req").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      try {
        await sbRest(`medal_requests?id=eq.${encodeURIComponent(btn.dataset.id)}`, {
          method: "PATCH",
          body: { status: "rejected" },
        });
        onNotice?.(`Заявка отклонена (${reviewerLabel}).`, "is-warn");
        await onAfterAction?.();
      } catch (err) {
        onNotice?.(err.message, "is-bad");
        btn.disabled = false;
      }
    });
  });
}

export async function renderProfileMedalIconsShelf(shelfEl, profileId, fallbackCatalog = []) {
  if (!shelfEl || !profileId) return;

  const [awardedRows, catRows, sectionsMap] = await Promise.all([
    sbRest(`medal_progress?profile_id=eq.${encodeURIComponent(profileId)}&awarded=eq.true&select=medal_code,points`).catch(() => []),
    sbRest("medals_catalog?select=slug,title,category,medal_ids,icon_id").catch(() => []),
    loadMedalSectionsMap(),
  ]);

  const awarded = Array.isArray(awardedRows) ? awardedRows : [];
  if (!awarded.length) return;

  const catMap = new Map();
  for (const m of Array.isArray(fallbackCatalog) ? fallbackCatalog : []) {
    if (m?.slug) catMap.set(String(m.slug), m);
  }
  for (const m of Array.isArray(catRows) ? catRows : []) {
    if (m?.slug) catMap.set(String(m.slug), { ...(catMap.get(String(m.slug)) || {}), ...m });
  }

  const grouped = new Map();
  for (const row of awarded) {
    const code = String(row.medal_code || "");
    const meta = catMap.get(code) || {};
    const rawCat = String(meta.category || "requirements").toLowerCase();
    const secKey = rawCat === "squad" ? "squad_work" : rawCat;

    const sectionCfg = sectionsMap.get(secKey);
    if (sectionCfg && !sectionCfg.isVisible) continue;

    const firstId = String(meta.icon_id || meta.medal_ids || "").split(/[,;\s]+/).find(Boolean) || "";
    if (!firstId) continue;

    if (!grouped.has(secKey)) grouped.set(secKey, []);
    grouped.get(secKey).push({
      src: `./medals/${encodeURIComponent(firstId)}.png`,
      title: meta.title || code,
    });
  }

  if (!grouped.size) return;

  const orderedSections = [...grouped.entries()].sort((a, b) => {
    const orderA = sectionsMap.get(a[0])?.sortOrder ?? 999;
    const orderB = sectionsMap.get(b[0])?.sortOrder ?? 999;
    if (orderA !== orderB) return orderA - orderB;
    const titleA = sectionsMap.get(a[0])?.title || MEDAL_SECTION_TITLES[a[0]] || a[0];
    const titleB = sectionsMap.get(b[0])?.title || MEDAL_SECTION_TITLES[b[0]] || b[0];
    return titleA.localeCompare(titleB, "ru");
  });

  shelfEl.className = "medal-sections";
  shelfEl.innerHTML = orderedSections.map(([secKey, icons]) => {
    const secTitle = sectionsMap.get(secKey)?.title || MEDAL_SECTION_TITLES[secKey] || secKey;
    return `
      <div>
        <div class="medal-section-title">${esc(secTitle)}</div>
        <div class="medal-icons-row">
          ${icons.map((ic) => `<img class="medal-icon-only" src="${esc(ic.src)}" alt="${esc(ic.title)}" title="${esc(ic.title)}" loading="lazy" />`).join("")}
        </div>
      </div>
    `;
  }).join("");
}
