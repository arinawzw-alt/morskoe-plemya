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
  const headers = {
    apikey: key,
    ...extra,
  };
  // Классический JWT (eyJ...) можно класть в Authorization; sb_publishable_... — только в apikey
  if (key.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function humanizeError(err, status, rawDetails = "") {
  const raw = String(err?.message || err || "");
  if (raw.includes("Failed to fetch") || raw.includes("NetworkError")) {
    return "Нет связи с базой данных (проверьте интернет, блокировщик рекламы и адрес Supabase).";
  }
  if (raw.includes("Insufficient pearls")) return "Недостаточно жемчужин.";
  if (raw.includes("Forbidden")) return "Недостаточно прав для этого действия.";
  if (raw.includes("Item unavailable")) return "Товар недоступен или в архиве.";
  if (raw.includes("Profile not found")) return "Профиль с таким CatWar ID не найден.";
  if (status === 401 || status === 403) return "Ошибка доступа к API (проверьте ключ в js/config.js и RLS).";
  if (status === 404) {
    return rawDetails
      ? `Функция или таблица не найдена в базе Supabase (${rawDetails}).`
      : "Функция или таблица не найдена в базе Supabase.";
  }
  if (status >= 500) return "Ошибка на стороне сервера базы данных.";
  return raw || "Неизвестная ошибка.";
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
  if (!isConfigured()) throw new Error("Supabase не настроен в js/config.js.");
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
    throw new Error(humanizeError(new Error(msg), res.status, msg));
  }
  return text ? JSON.parse(text) : null;
}

export async function sbRpc(fnName, params = {}) {
  if (!isConfigured()) throw new Error("Supabase не настроен в js/config.js.");
  let res;
  try {
    res = await fetch(`${BASE_URL}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      headers: buildHeaders({
        "Content-Type": "application/json",
      }),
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
    throw new Error(humanizeError(new Error(msg), res.status, msg));
  }
  return text ? JSON.parse(text) : null;
}

export async function uploadAvatarFile(catwarId, file) {
  if (!isConfigured()) throw new Error("Supabase не настроен в js/config.js.");
  if (file.size > 1024 * 1024) throw new Error("Файл аватара должен быть до 1 МБ.");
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
    const details = await parseErrorMessage(res);
    throw new Error(
      details
        ? `Не удалось загрузить аватар в хранилище (${res.status}): ${details}`
        : `Не удалось загрузить аватар в хранилище (${res.status}).`
    );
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
