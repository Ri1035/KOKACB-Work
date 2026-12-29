// 轻量 PWA Service Worker 注册：仅在安全上下文中静默注册，失败不影响核心功能。

export function registerPwa() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (!window.isSecureContext) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // 本地非 HTTPS 或受限环境忽略即可
    });
  });
}
