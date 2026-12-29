// 纯浏览器本地 PDF 文本层读取与 PP-OCRv4 ONNX-WASM 识别引擎。
// 所有运行时与权重均从同源 /r2/ 只读拉取，在浏览器本地推理，绝不上传用户文件。

import { R2_OCR_VENDOR_BASE } from "../../shared/version.js";
import { isTextLayerSparse } from "../core/ocr-format.js";
import { loadOcrModelAssets } from "./ocr-cache.js";

const PDFJS_URL = `${R2_OCR_VENDOR_BASE}/pdf.min.mjs`;
const PDFJS_WORKER_URL = `${R2_OCR_VENDOR_BASE}/pdf.worker.min.mjs`;
const ORT_URL = `${R2_OCR_VENDOR_BASE}/ort.wasm.min.mjs`;
const ESEARCH_OCR_URL = `${R2_OCR_VENDOR_BASE}/esearch-ocr.js`;

const MAX_RENDER_SIDE = 1600;
const MIN_RENDER_SCALE = 1.2;
const MAX_RENDER_SCALE = 2.0;

let pdfjsPromise = null;
let ocrInstancePromise = null;

function createAbortError() {
  const err = new Error("已取消本地文字提取");
  err.name = "AbortError";
  return err;
}

function checkAborted(signal) {
  if (signal?.aborted) throw createAbortError();
}

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(PDFJS_URL)
      .then((mod) => {
        if (mod?.GlobalWorkerOptions) {
          mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        }
        return mod;
      })
      .catch((error) => {
        pdfjsPromise = null;
        throw new Error(`加载 PDF 渲染内核失败：${error?.message || error}`);
      });
  }
  return pdfjsPromise;
}

async function ensureOcrInstance({ signal, onStage, onModelCached }) {
  if (ocrInstancePromise) return ocrInstancePromise;

  const task = (async () => {
    checkAborted(signal);
    onStage?.("正在加载本地 OCR 运行时（ONNX-WASM）…", 0.05);

    const [ort, ocrMod, assets] = await Promise.all([
      import(ORT_URL),
      import(ESEARCH_OCR_URL),
      loadOcrModelAssets({
        signal,
        onProgress: (loaded, total, phase) => {
          const pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          if (phase === "verifying") {
            onStage?.("正在校验 PP-OCRv4 模型 SHA-256…", 0.9);
          } else if (phase === "downloading") {
            onStage?.(`正在拉取 PP-OCRv4 中文模型 ${pct}%（写入本机 OPFS）…`, (pct / 100) * 0.85);
          }
        },
      }),
    ]);

    onModelCached?.();
    checkAborted(signal);
    onStage?.("正在初始化本地 PP-OCRv4 神经网络会话…", 0.94);

    if (ort?.env?.wasm) {
      ort.env.wasm.wasmPaths = `${R2_OCR_VENDOR_BASE}/`;
      ort.env.wasm.numThreads = self.crossOriginIsolated
        ? Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2))
        : 1;
      ort.env.wasm.simd = true;
    }

    if (typeof ocrMod.setOCREnv === "function") {
      ocrMod.setOCREnv({
        canvas: (w, h) => {
          if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          return c;
        },
      });
    }

    const instance = await ocrMod.init({
      ort,
      ortOption: {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      },
      det: {
        input: assets.detBytes,
      },
      rec: {
        input: assets.recBytes,
        decodeDic: assets.dictText,
        imgh: 48,
        optimize: { space: true },
      },
    });

    return instance;
  })();

  ocrInstancePromise = task.catch((error) => {
    ocrInstancePromise = null;
    throw error;
  });

  return ocrInstancePromise;
}

/** 打开 PDF Blob 读取总页数 */
export async function inspectPdfMeta(blob) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: true });
  const doc = await loadingTask.promise;
  const pageCount = doc.numPages;
  await doc.destroy().catch(() => {});
  return { pageCount };
}

/** 把 PDF 原生文本项整理成按行拼接的自然文本 */
function extractNativeText(textContent) {
  if (!textContent?.items?.length) return "";
  const lines = [];
  let current = "";
  let lastY = null;

  for (const item of textContent.items) {
    const str = typeof item.str === "string" ? item.str : "";
    const y = Array.isArray(item.transform) ? item.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (current.trim()) lines.push(current.trim());
      current = str;
    } else {
      current += str;
    }
    if (item.hasEOL) {
      if (current.trim()) lines.push(current.trim());
      current = "";
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.join("\n").trim();
}

/** 将 PDF 指定页渲染为白底 ImageData 供本地 OCR 识别 */
async function renderPageToImageData(page) {
  const baseViewport = page.getViewport({ scale: 1 });
  const longest = Math.max(baseViewport.width, baseViewport.height, 1);
  const scale = Math.max(MIN_RENDER_SCALE, Math.min(MAX_RENDER_SCALE, MAX_RENDER_SIDE / longest));
  const viewport = page.getViewport({ scale });
  const width = Math.max(1, Math.round(viewport.width));
  const height = Math.max(1, Math.round(viewport.height));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const imageData = ctx.getImageData(0, 0, width, height);
  // 主动释放画布像素缓冲
  canvas.width = 0;
  canvas.height = 0;
  return imageData;
}

/** 从 esearch-ocr 返回对象整理自然段落与平均置信度 */
function summarizeOcrResult(result) {
  const paragraphs =
    Array.isArray(result?.parragraphs) && result.parragraphs.length
      ? result.parragraphs
      : Array.isArray(result?.src)
        ? result.src
        : [];

  const texts = [];
  let sumConf = 0;
  let confCount = 0;

  for (const item of paragraphs) {
    const t = String(item?.text || "").trim();
    if (t) texts.push(t);
    if (Number.isFinite(item?.mean)) {
      sumConf += item.mean;
      confCount++;
    }
  }

  return {
    text: texts.join("\n\n").trim(),
    confidence: confCount ? sumConf / confCount : undefined,
  };
}

/**
 * 纯浏览器本地提取 PDF 指定页码文本：
 * - mode === "auto"：优先读取 PDF 原生文本层，扫描图页自动触发本地 PP-OCRv4 推理；
 * - mode === "ocr"：全部所选页强制渲染图像并执行本地 PP-OCRv4 推理。
 */
export async function extractPdfText(
  blob,
  { pages, mode = "auto", signal, onProgress, onPageDone, onModelCached } = {},
) {
  checkAborted(signal);
  onProgress?.("正在打开本地 PDF 文档…", 0.02);

  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: true });
  const doc = await loadingTask.promise;

  const targetPages =
    Array.isArray(pages) && pages.length
      ? pages.filter((p) => p >= 1 && p <= doc.numPages)
      : Array.from({ length: doc.numPages }, (_, i) => i + 1);

  const results = [];
  let ocrInstance = null;

  try {
    for (let i = 0; i < targetPages.length; i++) {
      checkAborted(signal);
      const pageNum = targetPages[i];
      const baseFraction = i / Math.max(1, targetPages.length);
      onProgress?.(`正在读取第 ${pageNum} 页（${i + 1}/${targetPages.length}）…`, baseFraction);

      const page = await doc.getPage(pageNum);
      let entry = null;

      if (mode === "auto") {
        const textContent = await page.getTextContent();
        const nativeText = extractNativeText(textContent);
        if (!isTextLayerSparse(nativeText)) {
          entry = { page: pageNum, source: "text", text: nativeText };
        }
      }

      if (!entry) {
        if (!ocrInstance) {
          ocrInstance = await ensureOcrInstance({
            signal,
            onModelCached,
            onStage: (msg, frac) => {
              onProgress?.(msg, baseFraction + (frac * 0.5) / Math.max(1, targetPages.length));
            },
          });
        }
        checkAborted(signal);
        onProgress?.(
          `第 ${pageNum} 页为图像页，正在执行本地 PP-OCRv4 识别（${i + 1}/${targetPages.length}）…`,
          (i + 0.35) / Math.max(1, targetPages.length),
        );
        const imageData = await renderPageToImageData(page);
        checkAborted(signal);
        const raw = await ocrInstance.ocr(imageData);
        const { text, confidence } = summarizeOcrResult(raw);
        entry = { page: pageNum, source: "ocr", text, confidence };
      }

      page.cleanup();
      results.push(entry);
      onPageDone?.(entry, results);
      onProgress?.(
        `已完成第 ${pageNum} 页（${i + 1}/${targetPages.length}）`,
        (i + 1) / Math.max(1, targetPages.length),
      );
    }

    return results;
  } finally {
    await doc.destroy().catch(() => {});
  }
}
