/** Прокси /api/* → FastAPI. Один origin для браузера: HttpOnly cookie остаётся first-party. */
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const BACKEND = () => process.env.BACKEND_INTERNAL_URL ?? "http://127.0.0.1:8100";
const FORWARD_REQUEST = ["accept", "authorization", "content-type", "cookie", "origin", "user-agent", "x-forwarded-for"];
const FORWARD_RESPONSE = ["content-type", "content-disposition", "cache-control", "retry-after", "www-authenticate"];
const MAX_BODY = 2_000_000;

async function proxy(request: NextRequest) {
  const headers = new Headers();
  for (const name of FORWARD_REQUEST) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const hasBody = !["GET", "HEAD"].includes(request.method);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) {
    return Response.json({ error: { code: "too_large", message: "Запрос слишком большой", details: [] } }, { status: 413 });
  }
  try {
    const upstream = await fetch(`${BACKEND()}${request.nextUrl.pathname}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      cache: "no-store",
    });
    const out = new Headers();
    for (const name of FORWARD_RESPONSE) {
      const value = upstream.headers.get(name);
      if (value) out.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) out.append("set-cookie", cookie);
    const empty = upstream.status === 204 || upstream.status === 304;
    return new Response(empty ? null : upstream.body, { status: upstream.status, headers: out });
  } catch {
    return Response.json({ error: { code: "bad_gateway", message: "Сервер API недоступен", details: [] } }, { status: 502 });
  }
}

export { proxy as DELETE, proxy as GET, proxy as PATCH, proxy as POST, proxy as PUT };
