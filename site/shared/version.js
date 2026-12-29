// 全站单一版本与路由常量源（两段式版本号：v1.0 → v1.9 → v2.0，逢十进一）

export const VERSION = "v1.4";
export const SITE_NAME = "KOKACB-Work";
export const SITE_ORIGIN = "https://kokacb-work.pages.dev";

/** R2 同源只读外挂资源入口（仅用于分发字库、引擎依赖与开源模型权重，绝不存储用户文件） */
export const R2_BASE_PATH = "/r2";
export const R2_MANIFEST_URL = "/r2/models/manifest.json";
export const R2_FONT_PACK_URL = "/vendor/caj2pdf/caj2pdf-fonts-v1.bin";
export const R2_OCR_VENDOR_BASE = "/r2/vendor/ocr";
export const R2_OCR_MODEL_BASE = "/r2/models/ppocr-v4-ch";
export const R2_PDF_VENDOR_BASE = "/r2/vendor/pdf";
