export async function loadMedalsCatalog() {
  const [medalsRes, rulesRes] = await Promise.all([
    fetch('./sql/medals_rows.sql'),
    fetch('./data/medal_requirement_rules.json')
  ]);
  const sqlText = await medalsRes.text();
  const rules = await rulesRes.json();

  const medals = parseMedalsInsert(sqlText);
  const rulesByCode = new Map();
  for (const r of rules) {
    const code = String(r.medal_code);
    if (!rulesByCode.has(code)) rulesByCode.set(code, []);
    rulesByCode.get(code).push(r);
  }
  for (const m of medals) {
    m.rules = (rulesByCode.get(String(m.code)) || []).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }
  return medals;
}

function parseMedalsInsert(sqlText) {
  const idx = sqlText.toUpperCase().indexOf('VALUES');
  if (idx === -1) return [];
  const blob = sqlText.slice(idx + 6);
  const rows = [];
  let i = 0;
  const n = blob.length;

  while (i < n) {
    if (blob[i] === '(') {
      i++;
      const vals = [];
      while (i < n) {
        while (i < n && /\s/.test(blob[i])) i++;
        if (blob[i] === ')') { i++; rows.push(vals); break; }
        if (blob[i] === "'") {
          i++;
          let buf = '';
          while (i < n) {
            if (blob[i] === "'" && blob[i + 1] === "'") { buf += "'"; i += 2; }
            else if (blob[i] === "'") { i++; break; }
            else { buf += blob[i++]; }
          }
          vals.push(buf);
        } else {
          const start = i;
          while (i < n && blob[i] !== ',' && blob[i] !== ')') i++;
          const tok = blob.slice(start, i).trim();
          if (/^null$/i.test(tok)) vals.push(null);
          else if (/^true$/i.test(tok)) vals.push(true);
          else if (/^false$/i.test(tok)) vals.push(false);
          else vals.push(tok);
        }
        while (i < n && /\s/.test(blob[i])) i++;
        if (blob[i] === ',') i++;
      }
    } else {
      i++;
    }
  }

  const cols = [
    'id','code','title','category','section_key','requirements','min_rank','scoring',
    'icon_url','is_archived','sort_order','updated_at','accrual_mode','image_path',
    'imgs','unique_entity_label','unique_entity_target','subcategory','is_tiered',
    'tier_3','tier_2','tier_1','requirements_summary','scoring_details','rules_count',
    'status_hint','ui_copy','self_report_enabled','disabled_notice_title',
    'disabled_notice_body','disabled_notice_btn'
  ];

  return rows.map(r => {
    const obj = {};
    cols.forEach((c, k) => obj[c] = r[k] ?? null);
    obj.is_archived = Boolean(obj.is_archived);
    obj.is_tiered = Boolean(obj.is_tiered);
    obj.self_report_enabled = Boolean(obj.self_report_enabled);
    obj.tier_3 = obj.tier_3 !== null ? Number(obj.tier_3) : null;
    obj.tier_2 = obj.tier_2 !== null ? Number(obj.tier_2) : null;
    obj.tier_1 = obj.tier_1 !== null ? Number(obj.tier_1) : null;
    try { obj.imgs = JSON.parse(obj.imgs || '[]'); } catch { obj.imgs = []; }
    return obj;
  });
}
