// 本地开发服务器：按路径精准模拟 Cloudflare Pages 的 _headers 与 R2 静态分发。
// 规则：仅 /caj 与 /caj/* 开启 COOP/COEP，避免阻断 /graph/* 的外部 CDN 与自定义图片。
// 用法：npm run dev（默认 http://127.0.0.1:8082，支持 PORT 环境变量）

import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../site", import.meta.url)));
const LOCAL_R2_DIR = resolve(fileURLToPath(new URL("../_tmp/r2", import.meta.url)));
const PORT = Number(process.env.PORT) || 8082;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".bin": "application/octet-stream",
  ".onnx": "application/octet-stream",
};

function isCajPath(pathname) {
  return pathname === "/caj" || pathname.startsWith("/caj/");
}

function securityHeaders(pathname, extra = {}) {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    "Cache-Control": "no-store",
    ...extra,
  };
  if (isCajPath(pathname)) {
    headers["Cross-Origin-Opener-Policy"] = "same-origin";
    headers["Cross-Origin-Embedder-Policy"] = "require-corp";
    headers["Cross-Origin-Resource-Policy"] = "same-origin";
  }
  return headers;
}

async function tryServeR2Mock(pathname, req, res) {
  let key = null;
  if (pathname === "/caj/vendor/caj2pdf/caj2pdf-fonts-v1.bin") {
    key = "kokacb-work/fonts/caj2pdf-fonts-v1.bin";
  } else if (pathname.startsWith("/r2/")) {
    key = "kokacb-work/" + pathname.slice("/r2/".length);
  }
  if (!key) return false;

  const target = resolve(LOCAL_R2_DIR, key);
  if (!target.startsWith(LOCAL_R2_DIR)) {
    res.writeHead(403).end("forbidden");
    return true;
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) return false;
    const headers = securityHeaders(pathname, {
      "Content-Type": TYPES[extname(target)] || "application/octet-stream",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Accept-Ranges": "bytes",
      "Content-Length": String(info.size),
    });
    if (req.method === "HEAD") {
      res.writeHead(200, headers).end();
      return true;
    }
    const body = await readFile(target);
    res.writeHead(200, headers).end(body);
    return true;
  } catch {
    // 若本地未缓存 R2 模拟文件，对 manifest.json 返回本地回退清单以便预览
    if (pathname === "/r2/models/manifest.json") {
      const body = JSON.stringify({
        namespace: "kokacb-work",
        mode: "local-dev",
        assets: [
          {
            id: "caj2pdf-fonts-v1",
            name: "CAJ/C8 原生文本字库包",
            path: "/caj/vendor/caj2pdf/caj2pdf-fonts-v1.bin",
            sizeBytes: 61493200,
            status: "r2-backed",
          },
        ],
        models: [],
      });
      res.writeHead(
        200,
        securityHeaders(pathname, {
          "Content-Type": "application/json; charset=utf-8",
          "Cross-Origin-Resource-Policy": "same-origin",
        }),
      );
      res.end(req.method === "HEAD" ? undefined : body);
      return true;
    }
    return false;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const rawPath = decodeURIComponent(url.pathname);

  if (rawPath === "/caj" || rawPath === "/graph") {
    res.writeHead(308, { Location: `${rawPath}/${url.search}` }).end();
    return;
  }

  if (await tryServeR2Mock(rawPath, req, res)) return;

  let pathname = rawPath;
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = resolve(ROOT, "." + normalize(pathname));

  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end("forbidden");
    return;
  }

  try {
    const info = await stat(file);
    if (info.isDirectory()) {
      res.writeHead(308, { Location: `${rawPath}/${url.search}` }).end();
      return;
    }
    const body = await readFile(file);
    const headers = securityHeaders(rawPath, {
      "Content-Type": TYPES[extname(file).toLowerCase()] || "application/octet-stream",
    });
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    try {
      const fallback = await readFile(join(ROOT, "404.html"));
      res.writeHead(404, securityHeaders("/", { "Content-Type": "text/html; charset=utf-8" }));
      res.end(req.method === "HEAD" ? undefined : fallback);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("not found");
    }
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`KOKACB-Work 本地预览已启动：http://127.0.0.1:${PORT}/`);
  console.log("  /       门户首页");
  console.log("  /graph/ 知识图谱工作台");
  console.log("  /caj/   CAJ → PDF（已开启路径级 COOP/COEP）");
});
