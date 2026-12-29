// Cloudflare Pages Functions 共享的 R2 只读流式分发模块。
// 设计目标：严格隔离命名空间前缀（kokacb-work/）、同源兼容 COEP、支持 Range 分片与 ETag 缓存。

const ALLOWED_PREFIX = "kokacb-work/";

const MIME_MAP = {
  ".bin": "application/octet-stream",
  ".onnx": "application/octet-stream",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

function guessContentType(key) {
  const lower = key.toLowerCase();
  for (const [ext, type] of Object.entries(MIME_MAP)) {
    if (lower.endsWith(ext)) return type;
  }
  return "application/octet-stream";
}

/** 校验并归一化对象键，防止路径穿越或越权读取同桶其他前缀 */
export function resolveScopedKey(rawSubpath) {
  if (typeof rawSubpath !== "string" || !rawSubpath) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(rawSubpath);
  } catch {
    return null;
  }
  const segments = decoded.split("/").filter(Boolean);
  if (!segments.length) return null;
  for (const seg of segments) {
    if (seg === "." || seg === ".." || seg.includes("\\") || seg.includes("\0")) {
      return null;
    }
  }
  return ALLOWED_PREFIX + segments.join("/");
}

/** 解析单段字节区间请求（bytes=start-end） */
function parseRange(rangeHeader, totalSize) {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return "invalid";
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return "invalid";

  let offset;
  let length;
  if (!rawStart) {
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return "invalid";
    offset = Math.max(0, totalSize - suffix);
    length = totalSize - offset;
  } else {
    offset = Number.parseInt(rawStart, 10);
    const end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), totalSize - 1) : totalSize - 1;
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(end) ||
      offset < 0 ||
      offset >= totalSize ||
      end < offset
    ) {
      return "invalid";
    }
    length = end - offset + 1;
  }
  return { offset, length, end: offset + length - 1 };
}

function baseHeaders(key, httpEtag, isManifest) {
  const headers = new Headers();
  headers.set("Content-Type", guessContentType(key));
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  // OCR / PDF 运行时供开启 COEP 的首页加载，携带 COEP/COOP 头保障 Worker 与动态模块畅通
  if (
    key.startsWith(`${ALLOWED_PREFIX}vendor/ocr/`) ||
    key.startsWith(`${ALLOWED_PREFIX}vendor/pdf/`)
  ) {
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
  }
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set(
    "Cache-Control",
    isManifest ? "public, max-age=300" : "public, max-age=31536000, immutable",
  );
  if (httpEtag) headers.set("ETag", httpEtag);
  return headers;
}

/** 将 R2 存储桶中的对象流式响应给同源客户端 */
export async function serveR2Object(context, key) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: "GET, HEAD, OPTIONS",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD, OPTIONS" },
    });
  }

  if (!env?.R2_BUCKET) {
    return new Response("R2 storage binding unavailable", { status: 503 });
  }

  const head = await env.R2_BUCKET.head(key);
  if (!head) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Cross-Origin-Resource-Policy": "same-origin" },
    });
  }

  const isManifest = key.endsWith("manifest.json");
  const headers = baseHeaders(key, head.httpEtag, isManifest);
  head.writeHttpMetadata(headers);
  if (!headers.get("Content-Type")) {
    headers.set("Content-Type", guessContentType(key));
  }

  const ifNoneMatch = request.headers.get("If-None-Match");
  if (ifNoneMatch && head.httpEtag && ifNoneMatch === head.httpEtag) {
    return new Response(null, { status: 304, headers });
  }

  if (request.method === "HEAD") {
    headers.set("Content-Length", String(head.size));
    return new Response(null, { status: 200, headers });
  }

  const rangeHeader = request.headers.get("Range");
  const parsedRange = parseRange(rangeHeader, head.size);
  if (parsedRange === "invalid") {
    headers.set("Content-Range", `bytes */${head.size}`);
    return new Response("Range Not Satisfiable", { status: 416, headers });
  }

  const object = parsedRange
    ? await env.R2_BUCKET.get(key, {
        range: { offset: parsedRange.offset, length: parsedRange.length },
      })
    : await env.R2_BUCKET.get(key);

  if (!object || !object.body) {
    return new Response("Not Found", { status: 404 });
  }

  if (parsedRange) {
    headers.set("Content-Range", `bytes ${parsedRange.offset}-${parsedRange.end}/${head.size}`);
    headers.set("Content-Length", String(parsedRange.length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("Content-Length", String(head.size));
  return new Response(object.body, { status: 200, headers });
}
