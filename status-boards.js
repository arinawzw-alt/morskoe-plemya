(() => {
  const BOARD_CONFIG = {
    baseDir: "./doski",
    youth: {
      key: "youth",
      title: "Остров Юности",
      baseFile: "DOSKA_OYu.png",
      squads: [
        { id: "AK", label: "Акулята", file: "DOSKA_OYu_AK.png" },
        { id: "DE", label: "Дельфинята", file: "DOSKA_OYu_DE.png" },
        { id: "KIT", label: "Китята", file: "DOSKA_OYu_KIT.png" },
        { id: "KR", label: "Крабики", file: "DOSKA_OYu_KR.png" },
        { id: "TU", label: "Тюленята", file: "DOSKA_OYu_TU.png" },
      ],
      bingo: {
        yesFile: "DOSKA_OYu_BI_ES.png",
        noFile: "DOSKA_OYu_BI_NO.png",
        yesLabel: "Бинго выполнено",
        noLabel: "Бинго не выполнено",
      },
    },
    teams: {
      key: "teams",
      title: "Команды",
      baseFile: "DOSKA_KOMANDY.png",
      ranks: [
        { id: "NET", label: "Не состою" },
        { id: "MV", label: "Молодой воин" },
        { id: "V", label: "Воин" },
        { id: "SV", label: "Старший воин" },
        { id: "KOM", label: "Командир" },
      ],
      items: [
        { id: "IS", label: "Исследователи", prefix: "DOSKA_IS_" },
        { id: "SOB", label: "Собиратели", prefix: "DOSKA_SOB_" },
        { id: "STR", label: "Стражи", prefix: "DOSKA_STR_" },
        { id: "NAD", label: "Надежды", prefix: "DOSKA_NAD_" },
      ],
    },
    islands: {
      key: "islands",
      title: "Острова",
      baseFile: "DOSKA_OSTROVA.png",
      states: {
        yes: { id: "ES", label: "Состоит" },
        no: { id: "NO", label: "Не состоит" },
      },
      items: [
        { id: "BOM", label: "Боевой остров «Медведь»", prefix: "DOSKA_BOM_" },
        { id: "OPA", label: "Остров Памяти", prefix: "DOSKA_OPA_" },
        { id: "OPO", label: "Остров Порядка", prefix: "DOSKA_OPO_" },
        { id: "UN", label: "Остров Юности", prefix: "DOSKA_UN_" },
        { id: "VES", label: "Остров Веселья", prefix: "DOSKA_VES_" },
      ],
    },
  };

  const imageCache = new Map();

  function loadImage(url) {
    if (imageCache.has(url)) return imageCache.get(url);
    const promise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve({ ok: true, img });
      img.onerror = () => resolve({ ok: false, img: null });
      img.src = url;
    });
    imageCache.set(url, promise);
    return promise;
  }

  function sanitizeSuffix(suffix) {
    return String(suffix || "")
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, "");
  }

  function buildCandidateUrls(fileName, themeSuffix) {
    const cleanSuffix = sanitizeSuffix(themeSuffix);
    const dotIdx = fileName.lastIndexOf(".");
    const baseName = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;
    const ext = dotIdx >= 0 ? fileName.slice(dotIdx) : ".png";
    const urls = [];

    if (cleanSuffix) {
      urls.push(`${BOARD_CONFIG.baseDir}/${baseName}_${cleanSuffix}${ext}`);
      urls.push(`${BOARD_CONFIG.baseDir}/themes/${cleanSuffix}/${fileName}`);
    }
    urls.push(`${BOARD_CONFIG.baseDir}/${fileName}`);
    return [...new Set(urls)];
  }

  function cleanFallback(resolvedUrl, fileName) {
    return !resolvedUrl.endsWith(`/${fileName}`);
  }

  async function resolveLayer(fileName, themeSuffix = "") {
    const candidates = buildCandidateUrls(fileName, themeSuffix);
    for (const url of candidates) {
      const res = await loadImage(url);
      if (res.ok) return { ok: true, img: res.img, url, fallback: cleanFallback(url, fileName) };
    }
    return { ok: false, img: null, url: candidates[candidates.length - 1], fallback: true };
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
  }

  async function composeBoard(baseFile, layerFiles, themeSuffix = "", includeBlob = true) {
    const baseRes = await resolveLayer(baseFile, themeSuffix);
    if (!baseRes.ok || !baseRes.img) {
      return { empty: false, fallback: true, missingBase: true, width: 0, height: 0, canvas: null, blob: null };
    }

    const width = baseRes.img.naturalWidth || baseRes.img.width;
    const height = baseRes.img.naturalHeight || baseRes.img.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    ctx.drawImage(baseRes.img, 0, 0, width, height);
    let anyFallback = Boolean(baseRes.fallback);
    let missingLayers = 0;

    for (const fileName of layerFiles) {
      const layer = await resolveLayer(fileName, themeSuffix);
      if (layer.ok && layer.img) {
        ctx.drawImage(layer.img, 0, 0, width, height);
        if (layer.fallback) anyFallback = true;
      } else {
        anyFallback = true;
        missingLayers += 1;
      }
    }

    const blob = includeBlob ? await canvasToBlob(canvas) : null;
    return { empty: false, fallback: anyFallback, missingBase: false, missingLayers, width, height, canvas, blob };
  }

  function normalizeRank(raw) {
    const upper = String(raw || "NET").toUpperCase();
    if (upper === "UCH") return "V";
    if (upper === "ZAM") return "MV";
    const allowed = new Set(BOARD_CONFIG.teams.ranks.map((r) => r.id));
    return allowed.has(upper) ? upper : "NET";
  }

  async function renderTeamsBoard(selection, themeSuffix = "", includeBlob = true) {
    const teamsSel = selection?.teams || {};
    const layers = BOARD_CONFIG.teams.items.map((item) => {
      const rank = normalizeRank(teamsSel[item.id]);
      return `${item.prefix}${rank}.png`;
    });
    return composeBoard(BOARD_CONFIG.teams.baseFile, layers, themeSuffix, includeBlob);
  }

  async function renderYouthBoard(selection, themeSuffix = "", includeBlob = true) {
    const squadSet = new Set(selection?.youthSquads || []);
    const layers = BOARD_CONFIG.youth.squads
      .filter((s) => squadSet.has(s.id))
      .map((s) => s.file);
    const bingoFile = selection?.youthBingo
      ? BOARD_CONFIG.youth.bingo.yesFile
      : BOARD_CONFIG.youth.bingo.noFile;
    layers.push(bingoFile);
    return composeBoard(BOARD_CONFIG.youth.baseFile, layers, themeSuffix, includeBlob);
  }

  async function renderIslandsBoard(selection, themeSuffix = "", includeBlob = true) {
    const islandsSel = selection?.islands || {};
    const layers = BOARD_CONFIG.islands.items.map((item) => {
      const state = islandsSel[item.id] ? "ES" : "NO";
      return `${item.prefix}${state}.png`;
    });
    return composeBoard(BOARD_CONFIG.islands.baseFile, layers, themeSuffix, includeBlob);
  }

  async function renderAllBoards(selection = {}, options = {}) {
    const themeSuffix = options?.themeSuffix || "";
    const includeBlob = options?.includeBlob !== false;
    const hasAnySelection =
      Boolean(selection?.youthBingo) ||
      Boolean(selection?.youthSquads?.length) ||
      Object.values(selection?.teams || {}).some((v) => normalizeRank(v) !== "NET") ||
      Object.values(selection?.islands || {}).some(Boolean);

    if (options?.emptyWhenEmpty && !hasAnySelection) {
      return {
        teams: { empty: true },
        youth: { empty: true },
        islands: { empty: true },
      };
    }

    const [teams, youth, islands] = await Promise.all([
      renderTeamsBoard(selection, themeSuffix, includeBlob),
      renderYouthBoard(selection, themeSuffix, includeBlob),
      renderIslandsBoard(selection, themeSuffix, includeBlob),
    ]);

    return { teams, youth, islands };
  }

  function formatRequestText({ name = "Игрок", catwarId = "—", themeTitle = "Стандартный", youthSquads = [], youthBingo = false, teams = {}, islands = {} }) {
    const rankMap = new Map(BOARD_CONFIG.teams.ranks.map((r) => [r.id, r.label]));
    const teamLines = BOARD_CONFIG.teams.items.map((item) => {
      const rankId = normalizeRank(teams[item.id]);
      return `• ${item.label}: ${rankMap.get(rankId) || "Не состою"}`;
    });

    const squadMap = new Map(BOARD_CONFIG.youth.squads.map((s) => [s.id, s.label]));
    const activeSquads = (youthSquads || []).map((id) => squadMap.get(id)).filter(Boolean);
    const youthLine = `Остров Юности: ${activeSquads.length ? activeSquads.join(", ") : "отряды не выбраны"}; ${youthBingo ? BOARD_CONFIG.youth.bingo.yesLabel : BOARD_CONFIG.youth.bingo.noLabel}`;

    const islandLines = BOARD_CONFIG.islands.items.map((item) => {
      const stateLabel = islands?.[item.id] ? BOARD_CONFIG.islands.states.yes.label : BOARD_CONFIG.islands.states.no.label;
      return `• ${item.label}: ${stateLabel}`;
    });

    return [
      `Заявка на доски статуса — ${name} (#${catwarId})`,
      `Дизайн: ${themeTitle}`,
      "",
      "Команды:",
      ...teamLines,
      "",
      youthLine,
      "",
      "Острова:",
      ...islandLines,
    ].join("\n");
  }

  window.StatusBoards = {
    config: BOARD_CONFIG,
    renderAllBoards,
    formatRequestText,
  };
})();
