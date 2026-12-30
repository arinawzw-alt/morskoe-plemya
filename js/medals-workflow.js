import { sbRest, esc } from "./db.js?v=11";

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
      if (err?.status === 409) duplicates.push(k);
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

export async function fetchAwardedMedalSlugs(profileId) {
  const slugs = new Set();
  if (!profileId) return slugs;

  const [progRows, reqRows, profileProgRows] = await Promise.all([
    sbRest(`medal_progress?profile_id=eq.${encodeURIComponent(profileId)}&awarded=eq.true&select=medal_code`).catch(() => []),
    sbRest(`medal_requests?profile_id=eq.${encodeURIComponent(profileId)}&status=eq.approved&select=medal_slug`).catch(() => []),
    sbRest(`profile_medal_progress?profile_id=eq.${encodeURIComponent(profileId)}&select=medal_key,awarded,is_awarded,total_points`).catch(() => []),
  ]);

  for (const r of Array.isArray(progRows) ? progRows : []) {
    if (r?.medal_code) slugs.add(String(r.medal_code));
  }
  for (const r of Array.isArray(reqRows) ? reqRows : []) {
    if (r?.medal_slug) slugs.add(String(r.medal_slug));
  }
  for (const r of Array.isArray(profileProgRows) ? profileProgRows : []) {
    if (!r?.medal_key) continue;
    if (r.awarded === true || r.is_awarded === true || Number(r.total_points || 0) >= 1) {
      slugs.add(String(r.medal_key));
    }
  }
  return slugs;
}

export async function renderProfileMedalIconsShelf(container, profileId) {
  if (!container || !profileId) return;

  const [slugs, catRows] = await Promise.all([
    fetchAwardedMedalSlugs(profileId),
    sbRest("medals_catalog?select=slug,title,icon_url,medal_ids,icon_id").catch(() => []),
  ]);

  if (!slugs.size) {
    container.innerHTML = `<div class="muted" style="font-size:13px;">Выданных медалей пока нет.</div>`;
    return;
  }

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
      `<div title="${label}" style="display:inline-flex;flex-direction:column;align-items:center;gap:4px;padding:8px 10px;border-radius:14px;background:var(--surface-soft);border:1px solid var(--border);min-width:84px;">
        <img src="${esc(url)}" alt="${label}" decoding="async" style="width:56px;height:56px;object-fit:contain;display:block;" onerror="this.closest('div').remove();" />
        <span style="font-size:11px;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${label}</span>
      </div>`
    );
  }

  if (!icons.length) return;

  container.className = "";
  container.style.display = "flex";
  container.style.flexWrap = "wrap";
  container.style.gap = "10px";
  container.style.alignItems = "center";
  container.innerHTML = icons.join("");
}
