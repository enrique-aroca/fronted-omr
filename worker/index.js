const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
]);

function stripHopByHop(headers) {
  const out = new Headers();
  for (const [key, value] of headers.entries()) {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    // Preserve Set-Cookie as separate headers
    if (lower === "set-cookie") {
      out.append(key, value);
    } else {
      out.set(key, value);
    }
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Solo gestionar rutas /api y /api/*
    if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) {
      return new Response("Not Found", { status: 404 });
    }

    const upstreamBase = (env.API_UPSTREAM_URL || "").replace(/\/+$/, "");
    if (!upstreamBase) {
      return Response.json(
        { detail: "API_UPSTREAM_URL no está configurada en el Worker." },
        { status: 500 },
      );
    }

    // Protección same-origin en el borde para métodos que modifican estado
    const origin = request.headers.get("Origin");
    if (
      origin &&
      request.method !== "GET" &&
      request.method !== "HEAD" &&
      request.method !== "OPTIONS"
    ) {
      try {
        if (new URL(origin).origin !== url.origin) {
          return Response.json(
            { detail: "Origen no permitido." },
            { status: 403 },
          );
        }
      } catch {
        return Response.json(
          { detail: "Cabecera Origin inválida." },
          { status: 403 },
        );
      }
    }

    const upstreamPath = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
    const upstreamUrl = new URL(`${upstreamBase}${upstreamPath}${url.search}`);

    const upstreamHeaders = new Headers();
    for (const [key, value] of request.headers.entries()) {
      const lower = key.toLowerCase();
      if (
        HOP_BY_HOP_HEADERS.has(lower) ||
        lower === "origin" ||
        lower === "referer" ||
        lower.startsWith("cf-") ||
        lower === "x-forwarded-for" ||
        lower === "x-forwarded-host" ||
        lower === "x-forwarded-proto" ||
        lower === "x-real-ip"
      ) {
        continue;
      }
      upstreamHeaders.set(key, value);
    }

    // Ajustar Origin al del upstream para que _enforce_same_origin en FastAPI acepte sesiones con cookie
    if (origin) {
      upstreamHeaders.set("Origin", upstreamUrl.origin);
    }

    const clientIp = request.headers.get("CF-Connecting-IP");
    if (clientIp) {
      upstreamHeaders.set("X-Client-Real-IP", clientIp);
      upstreamHeaders.set("X-Client-Forwarded-For", clientIp);
    }
    upstreamHeaders.set("X-Client-Host", url.host);

    if (env.PROXY_SHARED_SECRET) {
      upstreamHeaders.set("X-Proxy-Secret", env.PROXY_SHARED_SECRET);
    }

    const hasBody = request.method !== "GET" && request.method !== "HEAD";

    try {
      const upstreamRes = await fetch(upstreamUrl.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        body: hasBody ? request.body : undefined,
        redirect: "manual",
      });

      const responseHeaders = stripHopByHop(upstreamRes.headers);
      // Asegurar que respuestas de API no se cacheen por error
      if (!responseHeaders.has("Cache-Control")) {
        responseHeaders.set("Cache-Control", "no-store");
      }

      return new Response(upstreamRes.body, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: responseHeaders,
      });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "api_proxy_error",
          path: upstreamPath,
          method: request.method,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return Response.json(
        {
          detail:
            "No se pudo conectar con el servidor de inferencia desde Cloudflare.",
        },
        { status: 502 },
      );
    }
  },
};
