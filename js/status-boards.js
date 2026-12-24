(function () {
  const SUCCESS_TTL_MS = 5 * 60 * 1000;
  const imageCache = new Map(); // cacheKey -> { img, expiresAt }
  const inflightCache = new Map(); // cacheKey -> Promise<HTMLImageElement|null>

  const CONFIG = {
    youth: {
      squads: [
        { id: "AK", label: "Акулы" },
        { id: "DE", label: "Дельфины" },
        { id: "KIT", label: "Киты" },
        { id: "KR", label: "Крабы" },
        { id: "TU", label: "Тюлени" }
      ]
    },
    teams: {
      items: [
        { id: "IS", label: "Исследователи" },
        { id: "SOB", label: "Собиратели" },
        { id: "STR", label: "Стражи" },
        { id: "NAD", label: "Наблюдатели" }
      ],
      ranks: [
        { id: "NET", label: "Нет" },
        { id: "V", label: "Участник" },
        { id: "SV", label: "Старший участник" },
        { id: "MV", label: "Заместитель" },
        { id: "KOM", label: "Командир" }
      ]
    },
    islands: {
      items: [
        { id: "BOM", label: "Бом" },
        { id: "OPA", label: "Опа" },
        { id: "OPO", label: "Опо" },
        { id: "UN", label: "Ун" },
        { id: "VES", label: "Вес" }
      ]
    }
  };

  function normalizeStyleKey(raw) {
    const k = String(raw || "wood").trim().toLowerCase();
    return !k || k === "default" || k === "base" ? "wood" : k;
  }

  function getBaseDir() {
    if (typeof window.getStatusBoardsBaseDir === "function") {
      return String(window.getStatusBoardsBaseDir()).replace(/\/+$/, "");
    }
    return "./doski";
  }

  function buildCandidateUrls(fileName, styleKey) {
    const base = getBaseDir();
    const style = normalizeStyleKey(styleKey);
    if (style === "wood") {
      return [`${base}/${fileName}`];
    }
    return [
      `${base}/styles/${encodeURIComponent(style)}/${fileName}`,
      `${base}/${encodeURIComponent(style.toUpperCase())}/${fileName}`,
      `${base}/${fileName}`
    ];
  }

  function loadSingleImage(url, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("timeout"));
      }, timeoutMs);

      img.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(img);
      };

      img.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error("load_error"));
      };

      img.src = url;
    });
  }

  async function resolveImage(fileName, styleKey = "wood", { forceRefresh = false } = {}) {
    const style = normalizeStyleKey(styleKey);
    const cacheKey = `${style}::${fileName}`;
    const now = Date.now();

    const cached = imageCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.img;
    }

    if (!forceRefresh && inflightCache.has(cacheKey)) {
      return inflightCache.get(cacheKey);
    }

    const promise = (async () => {
      const urls = buildCandidateUrls(fileName, style);
      for (const rawUrl of urls) {
        const url = forceRefresh
          ? `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}v=${Date.now()}`
          : rawUrl;
        try {
          const img = await loadSingleImage(url);
          imageCache.set(cacheKey, { img, expiresAt: Date.now() + SUCCESS_TTL_MS });
          return img;
        } catch (_) {
          // Пробуем следующий кандидат / фолбэк на базовый файл
        }
      }
      imageCache.delete(cacheKey);
      return null;
    })();

    inflightCache.set(cacheKey, promise);
    return promise;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob || null), "image/png");
    });
  }

  function isSelectionEmpty(key, selection) {
    if (!selection) return true;
    if (key === "youth") {
      return !(selection.youthSquads?.length || selection.youthBingo);
    }
    if (key === "teams") {
      return !Object.values(selection.teams || {}).some((v) => v && v !== "NET");
    }
    if (key === "islands") {
      return !Object.values(selection.islands || {}).some(Boolean);
    }
    return true;
  }

  function getLayersForBoard(key, selection) {
    const layers = [];

    if (key === "teams") {
      layers.push("DOSKA_KOMANDY.png");
      const teams = selection?.teams || {};
      for (const item of CONFIG.teams.items) {
        const raw = String(teams[item.id] || "NET").toUpperCase();
        const rank = raw === "UCH" ? "V" : raw === "ZAM" ? "MV" : raw;
        layers.push(`DOSKA_${item.id}_${rank}.png`);
      }
      return layers;
    }

    if (key === "youth") {
      layers.push("DOSKA_OYu.png");
      const squads = new Set(selection?.youthSquads || []);
      for (const sq of CONFIG.youth.squads) {
        if (squads.has(sq.id)) {
          layers.push(`DOSKA_OYu_${sq.id}.png`);
        }
      }
      layers.push(selection?.youthBingo ? "DOSKA_OYu_BI_ES.png" : "DOSKA_OYu_BI_NO.png");
      return layers;
    }

    if (key === "islands") {
      layers.push("DOSKA_OSTROVA.png");
      const islands = selection?.islands || {};
      for (const item of CONFIG.islands.items) {
        layers.push(islands[item.id] ? `DOSKA_${item.id}_ES.png` : `DOSKA_${item.id}_NO.png`);
      }
      return layers;
    }

    return layers;
  }

  async function renderBoard(key, selection, options = {}) {
    if (options.emptyWhenEmpty && isSelectionEmpty(key, selection)) {
      return { empty: true };
    }

    const styleKey = normalizeStyleKey(options.styleKey || selection?.styleKey || "wood");
    const layerNames = getLayersForBoard(key, selection);
    const loaded = await Promise.all(
      layerNames.map((name) => resolveImage(name, styleKey, options))
    );

    const validImgs = loaded.filter(Boolean);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (!validImgs.length) {
      canvas.width = 360;
      canvas.height = 72;
      ctx.fillStyle = "#fff5f8";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#e7bfd0";
      ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
      ctx.fillStyle = "#7a4960";
      ctx.font = "14px sans-serif";
      ctx.fillText(`Доска ${key}: PNG не найден`, 16, 41);
      return {
        width: canvas.width,
        height: canvas.height,
        canvas,
        blob: null,
        fallback: true
      };
    }

    const baseImg = loaded[0] || validImgs[0];
    canvas.width = baseImg.naturalWidth || baseImg.width || 400;
    canvas.height = baseImg.naturalHeight || baseImg.height || 100;

    for (const img of validImgs) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    const blob = await canvasToBlob(canvas);
    const missingAny = loaded.some((img) => !img);

    return {
      width: canvas.width,
      height: canvas.height,
      canvas,
      blob,
      fallback: missingAny
    };
  }

  async function renderAllBoards(selection, options = {}) {
    const [youth, teams, islands] = await Promise.all([
      renderBoard("youth", selection, options),
      renderBoard("teams", selection, options),
      renderBoard("islands", selection, options)
    ]);
    return { youth, teams, islands };
  }

  function formatRequestText({ name = "Игрок", catwarId = "—", teams = {}, islands = {}, styleKey = "wood" } = {}) {
    const rankLabels = new Map(CONFIG.teams.ranks.map((r) => [r.id, r.label]));
    const teamParts = CONFIG.teams.items
      .map((item) => {
        const rank = teams[item.id] || "NET";
        if (rank === "NET") return null;
        return `${item.label} — ${rankLabels.get(rank) || rank}`;
      })
      .filter(Boolean);

    const islandParts = CONFIG.islands.items
      .filter((item) => islands[item.id])
      .map((item) => item.label);

    return [
      `Игрок: ${name} (ID ${catwarId})`,
      `Стиль: ${normalizeStyleKey(styleKey)}`,
      `Команды: ${teamParts.length ? teamParts.join(", ") : "нет"}`,
      `Острова: ${islandParts.length ? islandParts.join(", ") : "нет"}`
    ].join("\n");
  }

  function clearStatusBoardsCache() {
    imageCache.clear();
    inflightCache.clear();
  }

  window.StatusBoards = {
    config: CONFIG,
    renderAllBoards,
    formatRequestText,
    clearCache: clearStatusBoardsCache
  };
  window.clearStatusBoardsCache = clearStatusBoardsCache;

  document.addEventListener("portal:boards-updated", () => {
    clearStatusBoardsCache();
    document.dispatchEvent(new CustomEvent("portal:boards-ready"));
  });
})();
