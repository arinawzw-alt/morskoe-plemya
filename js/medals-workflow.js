import { sbRest, esc } from "./db.js?v=11";

export const MEDAL_SECTION_TITLES = {
  command: "Командные",
  island: "Островные",
  resource: "За добычу ресурсов",
  requirements: "За выполнение требований",
  squad_work: "За работу в отрядах Острова Юности",
  merit: "За заслуги перед племенем",
  other: "Иные",
};

export const CLAIM_TYPE_LABELS = {
  self: "Самоотпись",
  staff: "Ответственные",
  request: "По запросу",
  other: "Иные",
};

const YOUTH_SQUAD_SLUGS = new Set([
  "aktivistu_kotyachikh_otryadov",
  "aktivnomu_malku",
  "za_pobedu_v_kotyachikh_sorevnovaniyakh",
]);

export function normalizeCategoryKey(medal) {
  const slug = String(medal?.slug || "").trim().toLowerCase();
  if (YOUTH_SQUAD_SLUGS.has(slug)) return "squad_work";

  const raw = String(medal?.category || medal?.section || medal?.category_raw || "")
    .trim()
    .toLowerCase();

  if (
    raw.includes("остров юности") ||
    raw.includes("котячьих отряд") ||
    raw.includes("squad_work") ||
    raw.includes("youth_squad") ||
    raw.includes("youth_island") ||
    raw.includes("работа в отрядах")
  ) {
    return "squad_work";
  }
  if (raw.includes("command") || raw.includes("командн")) return "command";
  if (raw.includes("island") || raw.includes("островн")) return "island";
  if (raw.includes("resource") || raw.includes("добыч")) return "resource";
  if (raw.includes("requirement") || raw.includes("требован")) return "requirements";
  if (raw.includes("merit") || raw.includes("заслуг")) return "merit";
  return "other";
}

export function normalizeClaimTypeKey(medal) {
  const raw = String(medal?.claim_type || medal?.source_type || "").trim().toLowerCase();
  if (["self", "self_claim", "самоотпись"].includes(raw)) return "self";
  if (["staff", "responsible", "ответственные"].includes(raw)) return "staff";
  if (["request", "by_request", "по запросу"].includes(raw)) return "request";
  return "other";
}

export function normalizeUniqueItemKeys(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean))];
  }
  return [
    ...new Set(
      String(raw || "")
        .split(/[,;\n/\\]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
}

export async function registerUniqueMedalItems({ profileId, medalSlug, itemKeys, sourceLogId = null }) {
  const keys = normalizeUniqueItemKeys(itemKeys);
  const inserted = [];
  const duplicates = [];

  for (const k of keys) {
    try {
      await sbRest("medal_unique_items", {
        method: "POST",
        body: {
          profile_id: profileId,
          medal_slug: medalSlug,
          item_key: k,
          source_log_id: sourceLogId,
          is_voided: false,
        },
      });
      inserted.push(k);
    } catch (err) {
      if (err?.status === 409) {
        duplicates.push(k);
      }
    }
  }
  return { inserted, duplicates };
}

export async function voidUniqueMedalItemsByLog(sourceLogId) {
  if (!sourceLogId) return;
  await sbRest(`medal_unique_items?source_log_id=eq.${encodeURIComponent(sourceLogId)}`, {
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
}) {
  const keys = normalizeUniqueItemKeys(uniqueKeys.length ? uniqueKeys : targetId ? [targetId] : []);
  const created = await sbRest("medal_requests", {
    method: "POST",
    prefer: "return=representation",
    body: {
      profile_id: profile.id,
      catwar_id: profile.catwar_id || null,
      nickname: profile.nickname || null,
      medal_slug: medal.slug,
      medal_title: medal.title || medal.slug,
      proof,
      comment,
      target_id: targetId || keys[0] || null,
      unique_keys: keys,
      qty: Math.max(1, Number(qty || 1)),
      status: "pending",
    },
  });
  const reqId = Array.isArray(created) && created[0]?.id ? created[0].id : null;
  const dedup = await registerUniqueMedalItems({
    profileId: profile.id,
    medalSlug: medal.slug,
    itemKeys: keys,
    sourceLogId: reqId,
  });
  return { requestId: reqId, dedup };
}

export async function renderProfileMedalIconsShelf(container, profileId) {
  if (!container || !profileId) return;

  const [viewRows, progRows, reqRows, awardLogs, catRows] = await Promise.all([
    sbRest(`profile_medals_view?profile_id=eq.${encodeURIComponent(profileId)}&select=medal_slug,medal_code,medal_key`).catch(() => []),
    sbRest(`medal_progress?profile_id=eq.${encodeURIComponent(profileId)}&awarded=eq.true&select=medal_code`).catch(() => []),
    sbRest(`medal_requests?profile_id=eq.${encodeURIComponent(profileId)}&status=eq.approved&select=medal_slug`).catch(() => []),
    sbRest(`medal_activity_logs?profile_id=eq.${encodeURIComponent(profileId)}&activity_type=eq.medal_award&status=neq.voided&select=medal_key`).catch(() => []),
    sbRest("medals_catalog?select=slug,title,icon_url,medal_ids,icon_id").catch(() => []),
  ]);

  const slugs = new Set();
  for (const r of Array.isArray(viewRows) ? viewRows : []) {
    const key = r?.medal_slug || r?.medal_code || r?.medal_key;
    if (key) slugs.add(String(key));
  }
  for (const r of Array.isArray(progRows) ? progRows : []) {
    if (r?.medal_code) slugs.add(String(r.medal_code));
  }
  for (const r of Array.isArray(reqRows) ? reqRows : []) {
    if (r?.medal_slug) slugs.add(String(r.medal_slug));
  }
  for (const r of Array.isArray(awardLogs) ? awardLogs : []) {
    if (r?.medal_key) slugs.add(String(r.medal_key));
  }
  if (!slugs.size) return;

  const catMap = new Map((Array.isArray(catRows) ? catRows : []).map((m) => [String(m.slug), m]));
  const icons = [];

  for (const slug of slugs) {
    const m = catMap.get(slug);
    const url = m?.icon_url
      ? String(m.icon_url)
      : (() => {
          const firstId = String(m?.medal_ids || m?.icon_id || "").split(/[,;\s]+/).find(Boolean) || "";
          return firstId ? `./medals/${encodeURIComponent(firstId)}.png` : "";
        })();
    if (!url) continue;
    const label = esc(m?.title || slug);
    icons.push(
      `<img src="${esc(url)}" alt="${label}" title="${label}" decoding="async" style="width:64px;height:64px;object-fit:contain;display:block;" onerror="this.remove();" />`
    );
  }

  if (!icons.length) return;

  container.className = "";
  container.style.display = "flex";
  container.style.flexWrap = "wrap";
  container.style.gap = "12px";
  container.style.alignItems = "center";
  container.innerHTML = icons.join("");
}
