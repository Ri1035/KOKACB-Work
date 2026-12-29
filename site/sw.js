// KOKACB-Work 轻量离线 Service Worker。
// 约束：仅缓存静态应用壳、字体、WASM 与 R2 只读公共依赖，绝不缓存用户文件或写入型请求；
// 完整保留源站响应头（包括根路径 COOP/COEP 与 /graph/* 的剥离边界）。

const CACHE_NAME = "kokacb-work-v1.2";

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
  "/graph/",
];

const STATIC_EXT_RE = /\.(?:html|css|js|mjs|wasm|woff2|svg|png|webmanifest)$/i;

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

  // 58.6 MiB 字库交由 OPFS 专用缓存管理，不重复进入 CacheStorage；清单走网络优先
  if (
    url.pathname === "/vendor/caj2pdf/caj2pdf-fonts-v1.bin" ||
    url.pathname === "/r2/models/manifest.json"
  ) {
    return;
  }

  // 导航与 HTML：网络优先，断网时回退本地缓存
  if (request.mode === "navigate" || url.pathname === "/" || url.pathname === "/graph/") {
    event.respondWith(
      fetch(request)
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
    return;
  }

  // 同源不可变静态资源与 R2 只读依赖（/r2/vendor/*、/vendor/*、/fonts/* 等）：缓存优先并后台更新
  if (
    url.pathname.startsWith("/r2/vendor/") ||
    url.pathname.startsWith("/vendor/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/graph/assets/") ||
    STATIC_EXT_RE.test(url.pathname)
  ) {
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
  }
});
