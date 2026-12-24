(function () {
  const SUCCESS_TTL_MS = 5 * 60 * 1000;
  const successCache = new Map(); // key -> { url, expiresAt }
  const inflightCache = new Map(); // key -> Promise<string>

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function isSafeUrl(url) {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
    return true;
  }

  function buildBoardUrl(boardKey, bust = false) {
    const rawBase = typeof window.getStatusBoardUrl === "function"
      ? window.getStatusBoardUrl(boardKey)
      : `./doski/${encodeURIComponent(boardKey)}.png`;
    if (!isSafeUrl(rawBase)) return "";
    if (!bust) return rawBase;
    const sep = rawBase.includes("?") ? "&" : "?";
    return `${rawBase}${sep}v=${Date.now()}`;
  }

  function loadImageWithCheck(url, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const img = new Image();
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
        resolve(url);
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

  async function resolveBoardImage(boardKey, { forceRefresh = false } = {}) {
    const key = String(boardKey || "").trim();
    if (!key) return "";

    const now = Date.now();
    const cached = successCache.get(key);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.url;
    }

    if (!forceRefresh && inflightCache.has(key)) {
      return inflightCache.get(key);
    }

    const promise = (async () => {
      const url = buildBoardUrl(key, forceRefresh);
      if (!url) return "";
      try {
        await loadImageWithCheck(url);
        successCache.set(key, { url, expiresAt: Date.now() + SUCCESS_TTL_MS });
        return url;
      } catch (_) {
        successCache.delete(key);
        return "";
      } finally {
        inflightCache.delete(key);
      }
    })();

    inflightCache.set(key, promise);
    return promise;
  }

  async function renderStatusBoards({ forceRefresh = false } = {}) {
    const targets = [...document.querySelectorAll("[data-status-board]")];
    if (!targets.length) return;

    await Promise.all(
      targets.map(async (el) => {
        const boardKey = el.dataset.statusBoard;
        const url = await resolveBoardImage(boardKey, { forceRefresh });

        if (!url) {
          el.dataset.boardLoaded = "0";
          el.innerHTML = `<span class="muted">Доска временно недоступна.</span>`;
          return;
        }

        el.dataset.boardLoaded = "1";
        el.innerHTML = `<img src="${escapeHtml(url)}" alt="Доска ${escapeHtml(boardKey)}" loading="lazy" style="max-width:100%;height:auto;display:block;" />`;
      })
    );
  }

  function clearStatusBoardsCache() {
    successCache.clear();
    inflightCache.clear();
  }

  function buildRequestText({ youthBingo = false, teams = "", islands = "", comment = "" } = {}) {
    const lines = [
      "Заявка на обновление досок статуса:",
      `- Остров Юности (бинго): ${youthBingo ? "выполнено" : "не выполнено"}`,
      `- Команды: ${String(teams || "").trim() || "без изменений"}`,
      `- Острова: ${String(islands || "").trim() || "без изменений"}`,
    ];
    const extra = String(comment || "").trim();
    if (extra) lines.push(`- Комментарий: ${extra}`);
    return lines.join("\n");
  }

  const api = {
    ready: true,
    render: renderStatusBoards,
    resolve: resolveBoardImage,
    clearCache: clearStatusBoardsCache,
    buildRequestText,
  };

  window.statusBoardsReady = true;
  window.StatusBoards = api;
  window.renderStatusBoards = renderStatusBoards;
  window.clearStatusBoardsCache = clearStatusBoardsCache;

  document.addEventListener("portal:boards-updated", () => {
    renderStatusBoards({ forceRefresh: true });
  });

  const boot = () => {
    renderStatusBoards();
    document.dispatchEvent(new CustomEvent("portal:boards-ready", { detail: api }));
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
