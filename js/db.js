import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const BASE_URL = String(SUPABASE_URL || "").replace(/\/+$/, "");
const AUTH_TOKEN_STORAGE_KEYS = [
  "morskoe_auth_token",
  "sb_access_token",
  "supabase_access_token",
];

let runtimeAuthToken = "";

export function isConfigured() {
  return (
    BASE_URL &&
    !BASE_URL.includes("YOUR-PROJECT") &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_ANON_KEY.includes("YOUR-ANON-KEY")
  );
}

export function setAuthToken(token) {
  runtimeAuthToken = String(token || "").trim();
}

function getAuthToken() {
  if (runtimeAuthToken) return runtimeAuthToken;
  try {
    for (const k of AUTH_TOKEN_STORAGE_KEYS) {
      const val = localStorage.getItem(k);
      if (val && val.trim()) return val.trim();
    }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || "";
      if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const token = parsed?.access_token || parsed?.currentSession?.access_token;
        if (token) return String(token).trim();
      }
    }
  } catch {}
  return "";
}

function isJwt(token) {
  return String(token || "").split(".").length === 3;
}

function buildHeaders(extra = {}) {
  const key = String(SUPABASE_ANON_KEY || "").trim();
  const userToken = getAuthToken();
  const headers = { apikey: key, ...extra };
  if (!headers.Authorization) {
    if (userToken && isJwt(userToken)) {
      headers.Authorization = `Bearer ${userToken}`;
    } else if (key && isJwt(key)) {
      headers.Authorization = `Bearer ${key}`;
    }
  }
  return headers;
}

function humanizeError(err, status = 0, rawDetail = "") {
  const raw = String(rawDetail || err?.message || err || "");
  if (raw.includes("Failed to fetch") || raw.includes("NetworkError")) {
    return "Океан пока не отвечает — проверьте соединение и попробуйте снова.";
  }
  if (raw.includes("Insufficient pearls")) return "Не хватает жемчужин для этой покупки.";
  if (raw.includes("Forbidden")) return "Это действие доступно только персоналу племени.";
  if (raw.includes("Item unavailable")) return "Этот предмет сейчас недоступен.";
  if (raw.includes("Profile not found")) return "Участник с таким CatWar ID не найден.";
  if (raw.includes("Request already processed")) return "Заявка уже была обработана.";
  if (raw.includes("Reason required")) return "Укажите причину начисления.";
  if (status === 400) {
    return raw ? `Некорректный запрос к базе (400: ${raw}).` : "Некорректный запрос к базе (400).";
  }
  if (status === 401 || status === 403) {
    return raw
      ? `Не удалось подтвердить доступ к разделу (${status}: ${raw}).`
      : `Не удалось подтвердить доступ к разделу (${status}).`;
  }
  if (status === 404) {
    return raw
      ? `Раздел не найден на сервере (404: ${raw}).`
      : "Нужный раздел пока не готов на стороне сервера (404).";
  }
  if (status >= 500) return `Сервер временно перегружен (${status}), попробуйте чуть позже.`;
  return raw ? `Не удалось выполнить действие (${raw}).` : "Не удалось выполнить действие. Попробуйте ещё раз.";
}

async function parseErrorResponse(res, fallbackPrefix = "") {
  const text = await res.text();
  let msg = text;
  let code = "";
  try {
    const parsed = JSON.parse(text);
    code = parsed.code || "";
    msg = parsed.message || parsed.error || parsed.details || text;
  } catch {}
  const detail = [code, msg].filter(Boolean).join(": ");
  const err = new Error(humanizeError(new Error(detail), res.status, `${fallbackPrefix}${detail}`));
  err.status = res.status;
  err.rawMessage = detail;
  return err;
}

export async function sbRest(path, { method = "GET", body, prefer } = {}) {
  if (!isConfigured()) throw new Error("Портал ещё не подключён к журналу.");
  const cleanPath = String(path || "").replace(/^\/+/, "");
  const headers = buildHeaders({
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  });

  let res;
  try {
    res = await fetch(`${BASE_URL}/rest/v1/${cleanPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    const err = new Error(humanizeError(e));
    err.status = 0;
    throw err;
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, `${method} /${cleanPath} — `);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function sbRpc(fnName, params = {}) {
  if (!isConfigured()) throw new Error("Портал ещё не подключён к журналу.");
  let res;
  try {
    res = await fetch(`${BASE_URL}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      headers: buildHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(params),
    });
  } catch (e) {
    const err = new Error(humanizeError(e));
    err.status = 0;
    throw err;
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, `RPC ${fnName} — `);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function makeUniqueSuffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function uploadAvatarFile(catwarId, file) {
  if (!isConfigured()) throw new Error("Портал ещё не подключён к журналу.");
  if (file.size > 1024 * 1024) throw new Error("Портрет должен быть не тяжелее 1 МБ.");
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const objectPath = `${catwarId || "anon"}/${makeUniqueSuffix()}.${ext || "png"}`;

  const res = await fetch(`${BASE_URL}/storage/v1/object/avatars/${objectPath}`, {
    method: "POST",
    headers: buildHeaders({
      "Content-Type": file.type || "application/octet-stream",
      "x-upsert": "false",
    }),
    body: file,
  });

  if (!res.ok) {
    throw await parseErrorResponse(res, "Storage avatars — ");
  }
  return `${BASE_URL}/storage/v1/object/public/avatars/${objectPath}`;
}

export async function uploadBoardBlob(catwarId, boardKey, blob) {
  if (!isConfigured() || !blob) return null;
  const objectPath = `${catwarId || "anon"}/${makeUniqueSuffix()}-${boardKey}.png`;
  const res = await fetch(`${BASE_URL}/storage/v1/object/status-boards/${objectPath}`, {
    method: "POST",
    headers: buildHeaders({
      "Content-Type": "image/png",
      "x-upsert": "false",
    }),
    body: blob,
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, "Storage status-boards — ");
  }
  return `${BASE_URL}/storage/v1/object/public/status-boards/${objectPath}`;
}

export const db = {
  from(table) {
    const state = { filters: [], selectCols: "*", orderBy: null };
    const api = {
      select(cols = "*") {
        state.selectCols = cols;
        return api;
      },
      eq(col, val) {
        state.filters.push(`${col}=eq.${encodeURIComponent(val)}`);
        return api;
      },
      order(col, { ascending = true } = {}) {
        state.orderBy = `${col}.${ascending ? "asc" : "desc"}`;
        return api;
      },
      async _exec(method, body) {
        const qs = new URLSearchParams();
        if (method === "GET") qs.set("select", state.selectCols);
        for (const f of state.filters) {
          const eqIdx = f.indexOf("=");
          if (eqIdx > 0) qs.set(f.slice(0, eqIdx), f.slice(eqIdx + 1));
        }
        if (state.orderBy && method === "GET") qs.set("order", state.orderBy);
        const path = `${table}${qs.toString() ? `?${qs.toString()}` : ""}`;
        try {
          const data = await sbRest(path, {
            method,
            body,
            prefer: method === "POST" ? "return=representation" : undefined,
          });
          return { data, error: null };
        } catch (err) {
          return { data: null, error: err };
        }
      },
      insert(body) {
        return api._exec("POST", body);
      },
      update(body) {
        return api._exec("PATCH", body);
      },
      delete() {
        return api._exec("DELETE");
      },
      then(resolve, reject) {
        return api._exec("GET").then(resolve, reject);
      },
    };
    return api;
  },
};

export function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
