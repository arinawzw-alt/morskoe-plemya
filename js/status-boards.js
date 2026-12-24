(function () {
  const SUCCESS_TTL_MS = 5 * 60 * 1000;
  const successCache = new Map(); // key -> { url, expiresAt }
  const inflightCache = new Map(); // key -> Promise<string>

  const CONFIG = {
    youth: {
      squads: [
        { id: "SQ1", label: "Отряд 1" },
        { id: "SQ2", label: "Отряд 2" },
        { id: "SQ3", label: "Отряд 3" },
        { id: "SQ4", label: "Отряд 4" }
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

  const BOARD_FILES = {
    youth: "youth.png",
    teams: "teams.png",
    islands: "islands.png"
  };

  function buildBoardUrl(key, bust = false) {
    const base = typeof window.getStatusBoardUrl === "function"
      ? window.getStatusBoardUrl(key)
      : `./doski/${BOARD_FILES[key] || `${encodeURIComponent(key)}.png`}`;
    if (!bust) return base;
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}v=${Date.now()}`;
  }

  function loadImage(url, timeoutMs = 8000) {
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

  async function resolveBoardImage(key, { forceRefresh = false } = {}) {
    const k = String(key || "").trim();
    if (!k) return null;

    const now = Date.now();
    const cached = successCache.get(k);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.img;
    }

    if (!forceRefresh && inflightCache.has(k)) {
      return inflightCache.get(k);
    }

    const promise = (async () => {
      const url = buildBoardUrl(k, forceRefresh);
      try {
        const img = await loadImage(url);
        successCache.set(k, { img, expiresAt: Date.now() + SUCCESS_TTL_MS });
        return img;
      } catch (_) {
        successCache.delete(k);
        return null;
      } finally {
        inflightCache.delete(k);
      }
    })();

    inflightCache.set(k, promise);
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

  async function renderBoard(key, selection, options = {}) {
    if (options.emptyWhenEmpty && isSelectionEmpty(key, selection)) {
      return { empty: true };
    }

    const img = await resolveBoardImage(key, options);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (!img) {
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

    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    ctx.drawImage(img, 0, 0);
    const blob = await canvasToBlob(canvas);

    return {
      width: canvas.width,
      height: canvas.height,
      canvas,
      blob,
      fallback: false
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

  function formatRequestText({ name = "Игрок", catwarId = "—", teams = {}, islands = {} } = {}) {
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
      `Команды: ${teamParts.length ? teamParts.join(", ") : "нет"}`,
      `Острова: ${islandParts.length ? islandParts.join(", ") : "нет"}`
    ].join("\n");
  }

  function clearStatusBoardsCache() {
    successCache.clear();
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
