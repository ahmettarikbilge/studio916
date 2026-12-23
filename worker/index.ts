import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

type MediaEnv = Cloudflare.Env & { DB?: D1Database; BUCKET?: R2Bucket };
type MediaMeta = { bytes: number; contentType: string };

const OPEN_RANGE_CHUNK = 2 * 1024 * 1024;
const MAX_CACHE_CHUNK = 4 * 1024 * 1024;

function getEdgeCache(): Cache | undefined {
  return (globalThis.caches as unknown as { default?: Cache } | undefined)?.default;
}

async function serveLiveMedia(
  request: Request,
  url: URL,
  env: MediaEnv,
  ctx: ExecutionContext<unknown>,
): Promise<Response | null> {
  const id = url.searchParams.get("id") || "";
  const fileParam = url.searchParams.get("file");
  const n = fileParam === null || fileParam === "" ? NaN : Number(fileParam);
  if (!id || !Number.isInteger(n) || n < 0 || !env.DB || !env.BUCKET) return null;

  const cache = getEdgeCache();
  const metaKey = new Request(`https://${url.host}/__media-meta/${encodeURIComponent(id)}/${n}`);
  let meta: MediaMeta | null = null;

  if (cache) {
    const cachedMeta = await cache.match(metaKey);
    if (cachedMeta) {
      meta = (await cachedMeta.json()) as MediaMeta;
    }
  }

  if (!meta) {
    const row = await env.DB.prepare("SELECT status, details FROM projects WHERE id=?")
      .bind(id)
      .first<{ status: string; details: string }>();
    if (!row || row.status !== "live") return null;
    const parsed = JSON.parse(row.details) as { data?: { sizes?: number[] }; posterType?: string };
    const bytes = parsed.data?.sizes?.[n];
    if (!bytes) return null;
    meta = {
      bytes,
      contentType: n === 0 ? parsed.posterType || "image/jpeg" : "video/mp4",
    };
    if (cache) {
      ctx.waitUntil(
        cache.put(
          metaKey,
          new Response(JSON.stringify(meta), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=300",
            },
          }),
        ),
      );
    }
  }

  const { bytes, contentType } = meta;
  const isThumb = n === 0 && url.searchParams.get("thumb") === "1";

  if (isThumb) {
    const thumbCacheKey = new Request(
      `https://${url.host}/__r2-thumb/${encodeURIComponent(id)}/${bytes}`,
    );
    if (cache) {
      const hit = await cache.match(thumbCacheKey);
      if (hit) {
        const hitHeaders = new Headers(hit.headers);
        hitHeaders.set("X-Media-Cache", "HIT");
        return new Response(request.method === "HEAD" ? null : hit.body, {
          status: 200,
          headers: hitHeaders,
        });
      }
    }
    const thumbObj = await env.BUCKET.get(`${id}/thumb`);
    if (thumbObj && thumbObj.body) {
      const thumbHeaders = new Headers({
        "Content-Type": thumbObj.httpMetadata?.contentType || "image/webp",
        "Content-Length": String(thumbObj.size),
        ETag: `"${id}-thumb-${thumbObj.size}"`,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      });
      if (request.headers.get("if-none-match") === thumbHeaders.get("ETag")) {
        return new Response(null, { status: 304, headers: thumbHeaders });
      }
      if (request.method === "HEAD") {
        return new Response(null, { status: 200, headers: thumbHeaders });
      }
      const [toClient, toCache] = thumbObj.body.tee();
      if (cache) {
        ctx.waitUntil(
          cache.put(thumbCacheKey, new Response(toCache, { status: 200, headers: thumbHeaders })),
        );
      } else {
        toCache.cancel().catch(() => {});
      }
      thumbHeaders.set("X-Media-Cache", "MISS");
      return new Response(toClient, { status: 200, headers: thumbHeaders });
    }
  }

  const etag = `"${id}-${n}-${bytes}"`;
  const range = request.headers.get("range");

  const baseHeaders = new Headers({
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    ETag: etag,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });

  if (!range && request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: baseHeaders });
  }

  if (request.method === "HEAD") {
    baseHeaders.set("Content-Length", String(bytes));
    return new Response(null, { status: 200, headers: baseHeaders });
  }

  const key = `${id}/${n}`;

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    let start = 0;
    let end = bytes - 1;
    if (match) {
      if (match[1]) {
        start = Number(match[1]);
        end = match[2]
          ? Math.min(bytes - 1, Number(match[2]))
          : Math.min(bytes - 1, start + OPEN_RANGE_CHUNK - 1);
      } else if (match[2]) {
        const suffix = Number(match[2]);
        start = Math.max(0, bytes - suffix);
      }
    }
    if (!match || start < 0 || start > end || start >= bytes || (!match[1] && !match[2])) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${bytes}` },
      });
    }

    const length = end - start + 1;
    baseHeaders.set("Content-Range", `bytes ${start}-${end}/${bytes}`);
    baseHeaders.set("Content-Length", String(length));

    if (cache && length <= MAX_CACHE_CHUNK) {
      const chunkKey = new Request(
        `https://${url.host}/__r2-chunk/${encodeURIComponent(id)}/${n}/${bytes}/${start}-${end}`,
      );
      const hit = await cache.match(chunkKey);
      if (hit) {
        baseHeaders.set("X-Media-Cache", "HIT");
        return new Response(hit.body, { status: 206, headers: baseHeaders });
      }
      const item = await env.BUCKET.get(key, { range: { offset: start, length } });
      if (!item || !item.body) return null;
      const [toClient, toCache] = item.body.tee();
      const cacheHeaders = new Headers({
        "Content-Type": contentType,
        "Content-Length": String(length),
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      ctx.waitUntil(cache.put(chunkKey, new Response(toCache, { status: 200, headers: cacheHeaders })));
      baseHeaders.set("X-Media-Cache", "MISS");
      return new Response(toClient, { status: 206, headers: baseHeaders });
    }

    const item = await env.BUCKET.get(key, { range: { offset: start, length } });
    if (!item || !item.body) return null;
    baseHeaders.set("X-Media-Cache", "BYPASS");
    return new Response(item.body, { status: 206, headers: baseHeaders });
  }

  baseHeaders.set("Content-Length", String(bytes));
  if (cache && bytes <= MAX_CACHE_CHUNK) {
    const fullKey = new Request(
      `https://${url.host}/__r2-full/${encodeURIComponent(id)}/${n}/${bytes}`,
    );
    const hit = await cache.match(fullKey);
    if (hit) {
      baseHeaders.set("X-Media-Cache", "HIT");
      return new Response(hit.body, { status: 200, headers: baseHeaders });
    }
    const item = await env.BUCKET.get(key);
    if (!item || !item.body) return null;
    const [toClient, toCache] = item.body.tee();
    ctx.waitUntil(cache.put(fullKey, new Response(toCache, { status: 200, headers: baseHeaders })));
    baseHeaders.set("X-Media-Cache", "MISS");
    return new Response(toClient, { status: 200, headers: baseHeaders });
  }

  const item = await env.BUCKET.get(key);
  if (!item || !item.body) return null;
  baseHeaders.set("X-Media-Cache", "BYPASS");
  return new Response(item.body, { status: 200, headers: baseHeaders });
}

const LEGACY_HOSTS = new Set(["ahmettarikbilge.com", "www.ahmettarikbilge.com"]);

function renderLegacyLanding(targetUrl: string): Response {
  const safeHref = targetUrl
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<meta name="robots" content="noindex"/>
<link rel="canonical" href="https://s916.com.tr/"/>
<title>Ahmet Tarık Bilge</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:radial-gradient(circle at top,#1a2130 0%,#0b0f17 58%,#07090e 100%);color:#f5efe4;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
body{min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px}
.card{width:100%;max-width:380px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:22px;padding:36px 26px;border-radius:24px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);box-shadow:0 24px 80px rgba(0,0,0,.45)}
.name{font-size:13px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:#9ea6b5}
.btn{width:100%;display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:54px;padding:14px 24px;border-radius:16px;background:#f6b81a;color:#14151c;font-size:17px;font-weight:800;letter-spacing:.2px;text-decoration:none;transition:transform .12s ease,background .15s ease;box-shadow:0 10px 30px rgba(246,184,26,.25)}
.btn:hover{background:#ffc93f}
.btn:active{transform:scale(.97)}
.sub{font-size:13px;color:#8c95a6;line-height:1.5}
.sub b{color:#e6dccb;font-weight:600}
</style>
</head>
<body>
<main class="card">
<div class="name">Ahmet Tarık Bilge</div>
<a class="btn" href="${safeHref}">Studio 916</a>
<p class="sub">Dikey film sergisi artık <b>s916.com.tr</b> adresinde yayında.</p>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}

const worker = {
  async fetch(request: Request, env: MediaEnv, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const url = new URL(request.url);
    if (LEGACY_HOSTS.has(url.hostname)) {
      const target = `https://s916.com.tr${url.pathname}${url.search}`;
      return renderLegacyLanding(target);
    }
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      url.pathname === "/api" &&
      url.searchParams.has("id") &&
      url.searchParams.has("file") &&
      !request.headers.has("x-studio-space")
    ) {
      try {
        const mediaResp = await serveLiveMedia(request, url, env, ctx);
        if (mediaResp) return mediaResp;
      } catch (err) {
        console.error("Media fast-path error", err instanceof Error ? err.message : err);
      }
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
