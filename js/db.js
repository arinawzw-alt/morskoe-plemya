import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const BASE_URL = String(SUPABASE_URL || "").replace(/\/+$/, "");

export function isConfigured() {
  return (
    BASE_URL &&
    !BASE_URL.includes("YOUR-PROJECT") &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_ANON_KEY.includes("YOUR-ANON-KEY")
  );
}

function buildHeaders(extra = {}) {
  const key = String(SUPABASE_ANON_KEY || "").trim();
  const headers = { apikey: key, ...extra };
  if (key.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function humanizeError(err, status = 0) {
  const raw = String(err?.message || err || "");
  if (raw.includes("Failed to fetch") || raw.includes("NetworkError")) {
    return "Океан пока не отвечает — проверьте соединение и попробуйте снова.";
  }
  if (raw.includes("Insufficient pearls")) return "Не хватает жемчужин для этой покупки.";
  if (raw.includes("Forbidden")) return "Это действие доступно только персоналу племени.";
  if (raw.includes("Item unavailable")) return "Этот предмет сейчас недоступен.";
  if (raw.includes("Profile not found")) return "Участник с таким CatWar ID не найден.";
  if (raw.includes("Request already processed")) return "Заявка уже была обработана.";
  if (raw.includes("Reason required")) return "Укажите причину начисления.";
  if (status === 401 || status === 403) return "Не удалось подтвердить доступ к разделу.";
  if (status === 404) return "Нужный раздел пока не готов на стороне сервера.";
  if (status >= 500) return "Сервер временно перегружен, попробуйте чуть позже.";
  return raw ? `Не удалось выполнить действие (${raw}).` : "Не удалось выполнить действие. Попробуйте ещё раз.";
}

async function parseErrorMessage(res) {
  const text = await res.text();
  if (!text) return "";
  try {
    const parsed = JSON.parse(text);
    return parsed.message || parsed.error || text;
  } catch {
    return text;
  }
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
    throw new Error(humanizeError(e));
  }

  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      msg = parsed.message || parsed.error || parsed.code || text;
    } catch {}
    throw new Error(humanizeError(new Error(msg), res.status));
  }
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
    throw new Error(humanizeError(e));
  }

  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      msg = parsed.message || parsed.error || parsed.code || text;
    } catch {}
    throw new Error(humanizeError(new Error(msg), res.status));
  }
  return text ? JSON.parse(text) : null;
}

export async function uploadAvatarFile(catwarId, file) {
  if (!isConfigured()) throw new Error("Портал ещё не подключён к журналу.");
  if (file.size > 1024 * 1024) throw new Error("Портрет должен быть не тяжелее 1 МБ.");
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const objectPath = `${catwarId}/${Date.now()}.${ext || "png"}`;

  let res;
  try {
    res = await fetch(`${BASE_URL}/storage/v1/object/avatars/${objectPath}`, {
      method: "POST",
      headers: buildHeaders({
        "Content-Type": file.type || "application/octet-stream",
        "x-upsert": "true",
      }),
      body: file,
    });
  } catch (e) {
    throw new Error(humanizeError(e));
  }

  if (!res.ok) {
    await parseErrorMessage(res);
    throw new Error("Не удалось сохранить портрет. Попробуйте другой файл.");
  }
  return `${BASE_URL}/storage/v1/object/public/avatars/${objectPath}`;
}

export function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
