import { sbRest, esc } from "./db.js?v=12";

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

const FALLBACK_ICON_IDS = {
  za_aktivnoe_uchastie_v_zhizni_plemeni: "3256",
  aktivistu_komandy_issledovateley: "3259",
  aktivistu_komandy_sobirateley: "3265",
  aktivistu_komandy_strazhey: "3268",
  aktivistu_komandy_nadezhd: "3271",
  aktivistu_boevogo_ostrova: "3882",
  treneru_yunykh_kogtey: "3885",
  treneru_shkurodyorov: "3888",
  treneru_iskusnykh_khishchnikov: "1014",
  aktivistu_ostrova_veselya: "3274",
  aktivistu_ostrova_yunosti: "3277",
  aktivistu_ostrova_poryadka: "3280",
  aktivistu_ostrova_pamyati: "3283",
  dobytchiku_trav: "3295",
  dobytchiku_korallov: "3287",
  istrebitelyu_paukov: "3286",
  dobytchiku_perev: "3292",
  dobytchiku_redkostey: "3298",
  istrebitelyu_zhivotnykh: "3301",
  chistilshchiku: "3304",
  luchshemu_boytsu: "3307",
  issledovatelyu_glubin: "3262",
  aktivistu_kotyachikh_otryadov: "3313",
  aktivnomu_malku: "3318",
  za_pobedu_v_kotyachikh_sorevnovaniyakh: "3319",
  za_tvorchestvo: "3327",
  podvodnaya_lodka: "3330",
  nadziratelyu: "3337",
  zashchitniku_plemeni: "3345",
  za_podnyatie_boevogo_dukha_plemeni: "3308",
  delu_vremya_potekhe_ekhekhe: "4693",
  pomoshchniku_tselitelya: "3312",
  na_strazhe_poryadka: "1477",
  zastryal_v_detstve: "3328",
  znatoku_legend: "3324",
  molniya: "3329",
  boytsu_yunykh_kogtey_shkurodyorov_iskusnykh_khishchnikov: "3879",
  bravomu_voinu: "3336",
  sledopyt: "5506",
  zemleroy: "5507",
  skalolaz: "3332",
  zorkiy_glaz: "3333",
  nepotoplyaemyy: "3331",
  puteshestvennik: "3334",
  luchshemu_roditelyu: "3311",
  za_nastavlenie: "5330",
  otlichnomu_mentoru: "3323",
  za_pobedu_v_okhotnichem_sostyazanii: "3322",
  otlichnomu_ucheniku: "3320",
  starshim_voinam_za_pomoshch_v_organizatsii_raboty_plemeni: "3338",
  za_pomoshch_v_organizatsii_raboty_plemeni: "3339",
  morskoy_volk: "3335",
  za_razrabotku_sorevnovaniy: "3309",
  kuratoru: "3310",
  za_organizatsiyu_meropriyatiy: "3325",
  za_idei_i_aktivnoe_uchastie_v_krugakh: "3326",
  za_aktivnyy_vklad_v_obshchee_delo: "3321",
  za_vydayushchiesya_zaslugi_pered_plemenem: "627",
};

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

function resolveMedalIconUrl(medal, slug) {
  if (medal?.icon_url) return String(medal.icon_url);
  const rawIds = medal?.medal_ids || medal?.icon_id || FALLBACK_ICON_IDS[slug] || "";
  const firstId = String(rawIds).split(/[,;\s]+/).map((s) => s.trim()).find(Boolean) || "";
  return firstId ? `./medals/${encodeURIComponent(firstId)}.png` : "";
}

export async function renderProfileMedalIconsShelf(container, profileId) {
  if (!container || !profileId) return;

  const enc = encodeURIComponent(profileId);
  const [viewRows, progRows, reqRows, awardLogs, revokeLogs, catRows] = await Promise.all([
    sbRest(`profile_medals_view?profile_id=eq.${enc}&select=*`).catch(() => []),
    sbRest(`medal_progress?profile_id=eq.${enc}&awarded=eq.true&select=*`).catch(() => []),
    sbRest(`medal_requests?profile_id=eq.${enc}&status=eq.approved&select=*`).catch(() => []),
    sbRest(`medal_activity_logs?profile_id=eq.${enc}&activity_type=eq.medal_award&status=neq.voided&select=*`).catch(() => []),
    sbRest(`medal_activity_logs?profile_id=eq.${enc}&activity_type=eq.medal_revoke&status=neq.voided&select=*`).catch(() => []),
    sbRest("medals_catalog?select=*").catch(() => []),
  ]);

  const latestEventTs = new Map();
  const markTs = (slug, type, ts) => {
    if (!slug) return;
    const t = Date.parse(ts || 0) || 0;
    const prev = latestEventTs.get(slug) || { award: 0, revoke: 0 };
    if (type === "revoke") prev.revoke = Math.max(prev.revoke, t);
    else prev.award = Math.max(prev.award, t);
    latestEventTs.set(slug, prev);
  };

  const slugs = new Set();
  for (const r of Array.isArray(viewRows) ? viewRows : []) {
    const key = r?.medal_slug || r?.medal_code || r?.medal_key || r?.slug;
    if (key) { slugs.add(String(key)); markTs(String(key), "award", r?.created_at || r?.updated_at || 1); }
  }
  for (const r of Array.isArray(progRows) ? progRows : []) {
    const key = r?.medal_code || r?.medal_slug || r?.slug;
    if (key) { slugs.add(String(key)); markTs(String(key), "award", r?.created_at || r?.updated_at || 1); }
  }
  for (const r of Array.isArray(reqRows) ? reqRows : []) {
    const key = r?.medal_slug || r?.medal_code || r?.slug;
    if (key) { slugs.add(String(key)); markTs(String(key), "award", r?.created_at || 1); }
  }
  for (const r of Array.isArray(awardLogs) ? awardLogs : []) {
    const key = r?.medal_key || r?.medal_slug || r?.medal_code;
    if (key) { slugs.add(String(key)); markTs(String(key), "award", r?.created_at || 1); }
  }
  for (const r of Array.isArray(revokeLogs) ? revokeLogs : []) {
    const key = r?.medal_key || r?.medal_slug || r?.medal_code;
    if (key) markTs(String(key), "revoke", r?.created_at || 1);
  }
  for (const [slug, ts] of latestEventTs.entries()) {
    if (ts.revoke > 0 && ts.revoke >= ts.award) slugs.delete(slug);
  }
  if (!slugs.size) {
    container.innerHTML = `<div class="art-slot" style="min-height:92px;">Пока нет выданных медалей</div>`;
    return;
  }

  const catMap = new Map((Array.isArray(catRows) ? catRows : []).map((m) => [String(m.slug), m]));
  const icons = [];

  for (const slug of slugs) {
    const m = catMap.get(slug);
    const url = resolveMedalIconUrl(m, slug);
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
