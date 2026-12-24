(function () {
  const SUCCESS_TTL_MS = 5 * 60 * 1000;
  const successCache = new Map(); // key -> { url, expiresAt }
  const inflightCache = new Map(); // key -> Promise<string>

  function buildBoardUrl(boardKey, bust = false) {
    const base = typeof window.getStatusBoardUrl === "function"
      ? window.getStatusBoardUrl(boardKey)
      : `./doski/${encodeURIComponent(boardKey)}.png`;
    if (!bust) return base;
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}v=${Date.now()}`;
  }

  function loadImageWithCheck(url, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        img.src = "";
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
      try {
        await loadImageWithCheck(url);
        successCache.set(key, { url, expiresAt: Date.now() + SUCCESS_TTL_MS });
        return url;
      } catch (_) {
        // Не кэшируем null/ошибку — следующий рендер сможет повторить попытку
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
        el.innerHTML = `<img src="${url}" alt="Доска ${boardKey}" loading="lazy" style="max-width:100%;height:auto;display:block;" />`;
      })
    );
  }

  function clearStatusBoardsCache() {
    successCache.clear();
    inflightCache.clear();
  }

  window.renderStatusBoards = renderStatusBoards;
  window.clearStatusBoardsCache = clearStatusBoardsCache;

  document.addEventListener("portal:boards-updated", () => {
    renderStatusBoards({ forceRefresh: true });
  });

  document.addEventListener("DOMContentLoaded", () => {
    renderStatusBoards();
  });
})();
