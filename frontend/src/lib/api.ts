/** Клиент REST API. Access-токен живёт только в памяти; refresh — в HttpOnly cookie. */
import type { User } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details: { field: string; message: string }[] = []) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<User | null> | null = null;
let onSessionLost: () => void = () => {};

export const setSessionLostHandler = (fn: () => void) => { onSessionLost = fn; };
export const setAccessToken = (token: string | null) => { accessToken = token; };

async function parseError(response: Response): Promise<ApiError> {
  try {
    const body = await response.json();
    return new ApiError(response.status, body.error.message, body.error.details);
  } catch {
    return new ApiError(response.status, `Ошибка сервера (${response.status})`);
  }
}

/** Несекретный признак «возможно, есть сессия»: гости не делают заведомо неудачный refresh. */
const HINT = "mm-session";
export function setSessionHint(active: boolean) {
  try { if (active) localStorage.setItem(HINT, "1"); else localStorage.removeItem(HINT); } catch { /* хранилище недоступно */ }
}
function mayHaveSession(): boolean {
  try { return localStorage.getItem(HINT) === "1"; } catch { return true; }
}

async function doRefresh(): Promise<User | null> {
  if (!mayHaveSession()) return null;
  const response = await fetch("/api/auth/refresh", { method: "POST", credentials: "same-origin" });
  if (response.status === 401 || response.status === 403) {
    await response.text().catch(() => "");
    accessToken = null;
    setSessionHint(false);
    return null;
  }
  if (!response.ok) throw await parseError(response);
  const data = await response.json();
  accessToken = data.access_token;
  return data.user;
}

/** Один refresh одновременно, в том числе между вкладками (ротация токенов). */
export function refreshSession(): Promise<User | null> {
  refreshing ??= (async (): Promise<User | null> => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return await navigator.locks.request("mm-refresh", doRefresh);
    }
    return doRefresh();
  })().finally(() => { refreshing = null; });
  return refreshing;
}

export interface RequestOptions { method?: string; body?: unknown; auth?: boolean }

export async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const { method = "GET", body, auth = true } = options;
  const send = () => {
    const headers: Record<string, string> = {};
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    return fetch(`/api${path}`, {
      method, headers, credentials: "same-origin",
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  };
  let response = await send();
  if (response.status === 401 && auth) {
    if (await refreshSession()) response = await send();
    if (response.status === 401) onSessionLost();
  }
  if (!response.ok) throw await parseError(response);
  return response;
}

export async function api<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await request(path, options);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export async function download(path: string, fallbackName: string) {
  const response = await request(path);
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const details = error.details.slice(0, 4).map((d) => (d.field ? `${d.field}: ${d.message}` : d.message));
    return [error.message, ...details].join("\n");
  }
  return error instanceof Error ? error.message : "Неизвестная ошибка";
}
