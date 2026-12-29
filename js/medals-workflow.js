import { sbRest, esc } from "./db.js";

export const MEDAL_SECTION_TITLES = {
  command: "Командные",
  island: "Островные",
  resource: "Ресурсы",
  requirements: "Требования",
  squad_work: "Работа в отрядах",
  merit: "Заслуги",
};

export function normalizeUniqueItemKeys(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean))];
  }
  return [...new Set(
    String(raw || "")
      .split(/[,;\n/\\]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  )];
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
    } catch {
      duplicates.push(k);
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

export async function submitMedalRequest({ profile, medal, proof, comment = "", targetId = null, uniqueKeys = [], qty = 1 }) {
  const keys = normalizeUniqueItemKeys(uniqueKeys.length ? uniqueKeys : (targetId ? [targetId] : []));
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
  const [progRows, catRows] = await Promise.all([
    sbRest(`medal_progress?profile_id=eq.${encodeURIComponent(profileId)}&awarded=eq.true&select=medal_code`).catch(() => []),
    sbRest("medals_catalog?select=slug,title,category,medal_ids,icon_id").catch(() => []),
  ]);
  const awarded = Array.isArray(progRows) ? progRows : [];
  if (!awarded.length) return;

  const catMap = new Map((Array.isArray(catRows) ? catRows : []).map((m) => [String(m.slug), m]));
  const grouped = new Map();

  for (const row of awarded) {
    const m = catMap.get(String(row.medal_code));
    if (!m) continue;
    const sec = String(m.category || "requirements");
    if (!grouped.has(sec)) grouped.set(sec, []);
    grouped.get(sec).push(m);
  }

  if (!grouped.size) return;

  container.className = "medal-sections";
  container.innerHTML = [...grouped.entries()].map(([sec, items]) => {
    const title = MEDAL_SECTION_TITLES[sec] || sec;
    const icons = items.map((m) => {
      const id = String(m.icon_id || m.medal_ids || "").split(/[,;\s]+/).find(Boolean) || "";
      if (!id) return "";
      return `<img class="medal-icon-only" src="./medals/${encodeURIComponent(id)}.png" alt="${esc(m.title || m.slug)}" title="${esc(m.title || m.slug)}" loading="lazy" />`;
    }).join("");
    return `<div><div class="medal-section-title">${esc(title)}</div><div class="medal-icons-row">${icons}</div></div>`;
  }).join("");
}
