// 本地 PDF 无损合并与按页拆分/旋转工具。
// 按需从同源 R2 懒加载 pdf-lib（MIT，511 KiB），全程纯浏览器本地处理，绝不上传用户文件。

import { R2_PDF_VENDOR_BASE } from "../../shared/version.js";
import { splitPdfOutputName } from "../core/ocr-format.js";

const PDF_LIB_URL = `${R2_PDF_VENDOR_BASE}/pdf-lib.esm.min.js`;

let pdfLibPromise = null;

async function loadPdfLib() {
  if (!pdfLibPromise) {
    pdfLibPromise = import(PDF_LIB_URL).catch((error) => {
      pdfLibPromise = null;
      throw new Error(`加载本地 PDF 编排引擎失败：${error?.message || error}`);
    });
  }
  return pdfLibPromise;
}

/** 触发浏览器下载单个 PDF Blob */
export function triggerPdfDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** 生成带时间戳的合并 PDF 文件名 */
export function mergedPdfFileName(count) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `KOKACB-合并${count}份-${stamp}.pdf`;
}

/**
 * 将队列中多个 PDF Blob 按顺序无损合并为单个 PDF。
 * @param {Array<{ name: string, blob: Blob }>} entries
 * @param {{ onProgress?: (index: number, total: number, name: string) => void }} [options]
 */
export async function mergePdfBlobs(entries, { onProgress } = {}) {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new Error("至少需要 2 个已完成的 PDF 才能合并");
  }
  const { PDFDocument } = await loadPdfLib();
  const merged = await PDFDocument.create();

  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    onProgress?.(i, entries.length, item.name);
    const bytes = new Uint8Array(await item.blob.arrayBuffer());
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      merged.addPage(page);
    }
  }

  onProgress?.(entries.length, entries.length, "正在写入合并文件…");
  const outBytes = await merged.save();
  return {
    blob: new Blob([outBytes], { type: "application/pdf" }),
    filename: mergedPdfFileName(entries.length),
    pageCount: merged.getPageCount(),
  };
}

/**
 * 按 1-indexed 页码列表从单个 PDF 无损拆分抽取页面，并可选统一顺时针旋转。
 * @param {Blob} blob
 * @param {{ originalName: string, pages: number[], rotation?: 0 | 90 | 180 | 270 }} options
 */
export async function splitPdfBlob(blob, { originalName, pages, rotation = 0 }) {
  if (!Array.isArray(pages) || !pages.length) {
    throw new Error("请至少选择 1 个有效页码");
  }
  const { PDFDocument, degrees } = await loadPdfLib();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const indices = pages.map((p) => p - 1).filter((idx) => idx >= 0 && idx < total);
  if (!indices.length) {
    throw new Error(`未匹配到有效页码（共 ${total} 页）`);
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, indices);
  const delta = [0, 90, 180, 270].includes(Number(rotation)) ? Number(rotation) : 0;

  for (const page of copied) {
    if (delta) {
      const current = page.getRotation()?.angle || 0;
      page.setRotation(degrees((current + delta) % 360));
    }
    outDoc.addPage(page);
  }

  const outBytes = await outDoc.save();
  return {
    blob: new Blob([outBytes], { type: "application/pdf" }),
    filename: splitPdfOutputName(originalName, pages),
    pageCount: outDoc.getPageCount(),
  };
}
