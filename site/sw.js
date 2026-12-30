// KOKACB-Work 轻量离线 Service Worker。
// 约束：仅缓存静态应用壳、字体、WASM 与 R2 只读公共依赖，绝不缓存用户文件或写入型请求；
// 完整保留源站响应头（包括根路径 COOP/COEP 与 /graph/* 的剥离边界）。

const CACHE_NAME = "kokacb-work-v1.5";

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/styles.css",
  "/fonts.css",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon.png",
  "/shared/tokens.css",
  "/shared/theme.js",
  "/shared/version.js",
  "/shared/pwa.js",
  "/shared/llms-copy.js",
  "/graph/",
];

const IMMUTABLE_EXT_RE = /\.(?:wasm|woff2|svg|png|jpg|webp|ico)$/i;
const APP_ASSET_EXT_RE = /\.(?:html|css|js|mjs|webmanifest)$/i;

function isImmutableAsset(pathname) {
  return (
    pathname.startsWith("/r2/vendor/") ||
    pathname.startsWith("/vendor/") ||
    pathname.startsWith("/fonts/") ||
    pathname.startsWith("/graph/assets/") ||
    IMMUTABLE_EXT_RE.test(pathname)
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("kokacb-work-") && k !== CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 58.6 MiB 字库与 /r2/models/ 权重交由 OPFS 专用缓存管理，不重复进入 CacheStorage；清单走网络优先
  if (
    url.pathname === "/vendor/caj2pdf/caj2pdf-fonts-v1.bin" ||
    url.pathname.startsWith("/r2/models/")
  ) {
    return;
  }

  // 同源不可变静态依赖（R2 vendor、内核 WASM、字体与图标）：缓存优先并后台更新
  if (isImmutableAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((res) => {
            if (res.ok && res.type === "basic") {
              const copy = res.clone();
              caches
                .open(CACHE_NAME)
                .then((c) => c.put(request, copy))
                .catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
    return;
  }

  // 页面与应用脚本/样式：条件验证网络优先、断网回退缓存，避免发版升级时 HTML 与 JS/CSS 版本撕裂
  if (
    request.mode === "navigate" ||
    url.pathname === "/" ||
    url.pathname === "/graph/" ||
    APP_ASSET_EXT_RE.test(url.pathname)
  ) {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(request, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(request)),
    );
  }
});
