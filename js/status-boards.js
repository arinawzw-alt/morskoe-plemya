(function () {
  const BASE_DIR = "./doski/";

  const CONFIG = {
    youth: {
      baseImage: "DOSKA_OYu.png",
      bingoDoneImage: "DOSKA_OYu_BI_ES.png",
      bingoTodoImage: "DOSKA_OYu_BI_NO.png",
      squads: [
        { id: "AK", label: "Аква", image: "DOSKA_OYu_AK.png" },
        { id: "DE", label: "Дельфины", image: "DOSKA_OYu_DE.png" },
        { id: "KIT", label: "Киты", image: "DOSKA_OYu_KIT.png" },
        { id: "KR", label: "Крабы", image: "DOSKA_OYu_KR.png" },
        { id: "TU", label: "Тюлени", image: "DOSKA_OYu_TU.png" }
      ]
    },
    teams: {
      baseImage: "DOSKA_KOMANDY.png",
      items: [
        { id: "IS", label: "Искры", prefix: "DOSKA_IS_" },
        { id: "SOB", label: "Собратья", prefix: "DOSKA_SOB_" },
        { id: "STR", label: "Стражи", prefix: "DOSKA_STR_" },
        { id: "NAD", label: "Надежда", prefix: "DOSKA_NAD_" }
      ],
      ranks: [
        { id: "NET", label: "Нет", suffix: "NET.png", badge: "" },
        { id: "V", label: "Участник", suffix: "V.png", badge: "УЧ" },
        { id: "SV", label: "Старший", suffix: "SV.png", badge: "СТ" },
        { id: "MV", label: "Зам", suffix: "MV.png", badge: "ЗАМ" },
        { id: "KOM", label: "Командир", suffix: "KOM.png", badge: "КОМ" }
      ]
    },
    islands: {
      baseImage: "DOSKA_OSTROVA.png",
      items: [
        { id: "BOM", label: "Бом", yesImage: "DOSKA_BOM_ES.png", noImage: "DOSKA_BOM_NO.png" },
        { id: "OPA", label: "Опа", yesImage: "DOSKA_OPA_ES.png", noImage: "DOSKA_OPA_NO.png" },
        { id: "OPO", label: "Опо", yesImage: "DOSKA_OPO_ES.png", noImage: "DOSKA_OPO_NO.png" },
        { id: "UN", label: "Юн", yesImage: "DOSKA_UN_ES.png", noImage: "DOSKA_UN_NO.png" },
        { id: "VES", label: "Вес", yesImage: "DOSKA_VES_ES.png", noImage: "DOSKA_VES_NO.png" }
      ]
    }
  };

  const imageCache = new Map();

  function assetUrl(fileName) {
    const clean = String(fileName || "").replace(/^\/+/, "");
    return encodeURI(`${BASE_DIR}${clean}`);
  }

  function loadImage(fileName) {
    const url = assetUrl(fileName);
    if (imageCache.has(url)) return imageCache.get(url);

    const promise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });

    imageCache.set(url, promise);
    return promise;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve) => {
      if (!canvas || typeof canvas.toBlob !== "function") {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob || null), "image/png");
    });
  }

  function createFallbackCanvas(width, height, title, lines) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#fff5f9");
    grad.addColorStop(1, "#ffe3ef");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#e56b9f";
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, width - 12, height - 12);

    ctx.fillStyle = "#3d2030";
    ctx.font = "bold 20px system-ui, -apple-system, sans-serif";
    ctx.fillText(title, 20, 36);

    ctx.font = "14px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#7c566a";
    let y = 66;
    for (const line of lines) {
      if (y > height - 18) break;
      ctx.fillText(line, 20, y);
      y += 24;
    }

    return canvas;
  }

  async function drawLayeredBoard({ width, height, title, layers, fallbackLines }) {
    const baseImg = layers.length ? await loadImage(layers[0].file) : null;
    const canvas = document.createElement("canvas");
    canvas.width = baseImg?.naturalWidth || width;
    canvas.height = baseImg?.naturalHeight || height;

    const ctx = canvas.getContext("2d");
    let usedFallback = false;

    if (!baseImg || !ctx) {
      usedFallback = true;
      const fb = createFallbackCanvas(width, height, title, fallbackLines);
      return {
        canvas: fb,
        blob: null,
        width: fb.width,
        height: fb.height,
        fallback: true
      };
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);

    for (let i = 1; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer?.file) continue;
      const img = await loadImage(layer.file);
      if (img) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      } else {
        usedFallback = true;
      }
    }

    const blob = await canvasToPngBlob(canvas);
    return {
      canvas,
      blob,
      width: canvas.width,
      height: canvas.height,
      fallback: usedFallback
    };
  }

  async function renderYouthBoard(selection = {}) {
    const squads = Array.isArray(selection.youthSquads) ? selection.youthSquads : [];
    const squadSet = new Set(squads);
    const layers = [{ file: CONFIG.youth.baseImage }];

    for (const sq of CONFIG.youth.squads) {
      if (squadSet.has(sq.id)) {
        layers.push({ id: sq.id, file: sq.image });
      }
    }

    layers.push({
      id: "BINGO",
      file: selection.youthBingo ? CONFIG.youth.bingoDoneImage : CONFIG.youth.bingoTodoImage
    });

    const lines = [
      `Отряды: ${squads.length ? squads.join(", ") : "нет"}`,
      `Бинго: ${selection.youthBingo ? "да" : "нет"}`
    ];

    return drawLayeredBoard({
      width: 680,
      height: 150,
      title: "Остров Юности",
      layers,
      fallbackLines: lines
    });
  }

  async function renderTeamsBoard(selection = {}) {
    const teams = selection.teams || {};
    const layers = [{ file: CONFIG.teams.baseImage }];
    const lines = [];

    for (const item of CONFIG.teams.items) {
      const rawRank = teams[item.id] || "NET";
      const mappedRank = rawRank === "UCH" ? "V" : rawRank === "ZAM" ? "MV" : rawRank;
      const rankObj = CONFIG.teams.ranks.find((r) => r.id === mappedRank) || CONFIG.teams.ranks[0];
      lines.push(`${item.label}: ${rankObj.label}`);
      layers.push({
        id: item.id,
        file: `${item.prefix}${rankObj.suffix}`,
        badge: rankObj.badge || rankObj.label
      });
    }

    return drawLayeredBoard({
      width: 680,
      height: 150,
      title: "Команды",
      layers,
      fallbackLines: lines
    });
  }

  async function renderIslandsBoard(selection = {}) {
    const islands = selection.islands || {};
    const layers = [{ file: CONFIG.islands.baseImage }];
    const active = [];

    for (const item of CONFIG.islands.items) {
      const isOpen = Boolean(islands[item.id]);
      if (isOpen) active.push(item.label);
      layers.push({
        id: item.id,
        file: isOpen ? item.yesImage : item.noImage
      });
    }

    return drawLayeredBoard({
      width: 680,
      height: 150,
      title: "Острова",
      layers,
      fallbackLines: [`Открыто: ${active.length ? active.join(", ") : "нет"}`]
    });
  }

  async function renderAllBoards(selection = {}) {
    const [youth, teams, islands] = await Promise.all([
      renderYouthBoard(selection),
      renderTeamsBoard(selection),
      renderIslandsBoard(selection)
    ]);
    return { youth, teams, islands };
  }

  function formatRequestText({ name, catwarId, teams = {}, islands = {} } = {}) {
    const teamParts = CONFIG.teams.items
      .map((item) => {
        const rawRank = teams[item.id] || "NET";
        const mappedRank = rawRank === "UCH" ? "V" : rawRank === "ZAM" ? "MV" : rawRank;
        if (mappedRank === "NET") return null;
        const rankObj = CONFIG.teams.ranks.find((r) => r.id === mappedRank);
        return `${item.label} — ${rankObj ? rankObj.label : mappedRank}`;
      })
      .filter(Boolean);

    const islandParts = CONFIG.islands.items
      .filter((item) => Boolean(islands[item.id]))
      .map((item) => item.label);

    const header = `${name || "Игрок"}${catwarId ? ` (ID ${catwarId})` : ""}`;
    const lines = [
      `Запрос на обновление досок статуса: ${header}`,
      `Команды: ${teamParts.length ? teamParts.join(", ") : "нет"}`,
      `Острова: ${islandParts.length ? islandParts.join(", ") : "нет"}`
    ];
    return lines.join("\n");
  }

  window.StatusBoards = {
    config: CONFIG,
    renderYouthBoard,
    renderTeamsBoard,
    renderIslandsBoard,
    renderAllBoards,
    formatRequestText
  };
})();
