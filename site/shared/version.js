// 全站单一版本与路由常量源（两段式版本号：v1.0 → v1.9 → v2.0，逢十进一）

export const VERSION = "v1.0";
export const SITE_NAME = "KOKACB-Work";
export const SITE_ORIGIN = "https://kokacb-work.pages.dev";

/** R2 同源只读分发入口（Cloudflare Pages Function 代理至 vectorkit-models/kokacb-work/*） */
export const R2_BASE_PATH = "/r2";
export const R2_MANIFEST_URL = "/r2/models/manifest.json";
export const R2_FONT_PACK_URL = "/caj/vendor/caj2pdf/caj2pdf-fonts-v1.bin";
