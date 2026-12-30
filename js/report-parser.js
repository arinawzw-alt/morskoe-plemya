const ROLE_MAP = {
  'ведущий': 'leader',
  'проводящий': 'leader',
  'проводил': 'leader',
  'собрал': 'leader',
  'собравший': 'leader',
  'вели': 'leader',
  'принимал': 'leader',
  'руководил': 'leader',
  'помощник': 'helper',
  'помощники': 'helper',
  'помощник(и)': 'helper',
  'сопровождающие': 'watcher',
  'следил': 'watcher',
  'ведущие и следящие': 'watcher',
  'участники': 'participant',
  'участвовал': 'participant',
  'ходили': 'participant',
  'ученики': 'participant',
  'слушатели': 'participant',
  'слушатели (ученики)': 'participant',
  'слушатели (мв+)': 'participant',
  'победители': 'winner',
  'активный карман': 'active_pocket',
  'пассивный карман': 'passive_pocket',
  'котята': 'participant',
  'сдавал': 'participant'
};

export function normalizeReportText(raw = '') {
  return String(raw)
    .replace(/\[\/?(?:b|i|u|s|center|left|right|color|size|url|quote|code|list|\*)[^\]]*\]/gi, '')
    .replace(/[\u2800\u200b\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function normalizeHeader(line = '') {
  return normalizeReportText(line).replace(/[.!?:]+$/g, '').toLowerCase().trim();
}

function isJoinRequest(blockText = '') {
  return /^я,\s*.+?\[\/?linkid[^\]]*\]/i.test(blockText.trim());
}

function extractEntries(value = '', roleName = 'participant') {
  const clean = value.replace(/\*.*$/gm, '').trim();
  if (!clean) return [];
  return clean.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).map((chunk) => {
    const idMatch = chunk.match(/\[(\d+)\]|\((\d+)\)/);
    const pointsMatch = chunk.match(/\((\d+(?:[.,]\d+)?)\s*(?:балл\w*|сектор\w*|побед\w*)?\)/i);
    const hasWatchMark = /присмотр/i.test(chunk);
    const isThreeLegged = /тр[её]хлап/i.test(chunk);
    const identifier = chunk.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '').trim();
    return {
      raw_identifier: chunk,
      identifier: identifier || chunk,
      external_id: idMatch ? (idMatch[1] || idMatch[2]) : null,
      role_name: hasWatchMark ? 'watcher' : roleName,
      explicit_multiplier: pointsMatch ? Number(pointsMatch[1].replace(',', '.')) : null,
      is_three_legged: isThreeLegged
    };
  });
}

function matchRule(headerNorm, fields, rules) {
  if (/^урок$/.test(headerNorm)) {
    const hasMixed = Boolean(fields['слушатели (мв+)']);
    return {
      rule: rules.find((r) => r.rule_key === (hasMixed ? 'lesson_researchers' : 'lesson_hopes')) || null,
      needs_team_review: true
    };
  }
  for (const rule of rules) {
    const aliases = (rule.aliases || []).map((a) => normalizeHeader(a));
    if (aliases.includes(headerNorm)) return { rule, needs_team_review: false };
  }
  return { rule: null, needs_team_review: false };
}

export function parseReportsBatch(rawText, rules = []) {
  const normalized = normalizeReportText(rawText);
  if (!normalized) return [];
  const rawBlocks = normalized.split(/\n{2,}/).map((b) => b.trim()).filter((b) => b && !isJoinRequest(b));

  return rawBlocks.map((block, index) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const headerLine = lines[0] || '';
    const headerNorm = normalizeHeader(headerLine);
    const fields = {};
    const entries = [];

    for (const line of lines.slice(1)) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const keyNorm = normalizeHeader(line.slice(0, colonIdx));
      const val = line.slice(colonIdx + 1).trim();
      fields[keyNorm] = val;
      const roleName = ROLE_MAP[keyNorm];
      if (roleName && val) entries.push(...extractEntries(val, roleName));
    }

    const { rule, needs_team_review } = matchRule(headerNorm, fields, rules);
    const seen = new Set();
    const dedupedEntries = entries.filter((item) => {
      const key = `${item.role_name}:${(item.external_id || item.identifier).toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return {
      block_index: index,
      raw_block: block,
      header: headerLine,
      rule_key: rule ? rule.rule_key : null,
      medal_slug: rule ? rule.medal_slug : null,
      reward_mode: rule ? rule.reward_mode : 'fixed',
      lesson_team: rule ? rule.lesson_team : null,
      needs_team_review,
      status: rule ? (needs_team_review ? 'needs_team' : 'ready') : 'unresolved',
      fields,
      entries: dedupedEntries
    };
  });
}
