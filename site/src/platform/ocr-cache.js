// R2 只读外挂 PP-OCRv4 中文轻量模型的浏览器 OPFS 缓存管理。
// 所有权重仅由浏览器本地只读拉取并经 SHA-256 完整性校验后写入 OPFS，绝不上传任何用户文件。

import { R2_OCR_MODEL_BASE } from "../../shared/version.js";
import { isOpfsSupported } from "./font-cache.js";

const OPFS_OCR_DIR = "kokacb-ocr-models";
const LOCK_NAME = "kokacb-ocr-ppocr-v4-ch";

export const OCR_MODEL_PACK = Object.freeze({
  id: "ppocr-v4-ch",
  name: "PP-OCRv4 中文轻量识别模型",
  files: Object.freeze([
    Object.freeze({
      key: "det",
      name: "ch_PP-OCRv4_det_infer.onnx",
      url: `${R2_OCR_MODEL_BASE}/ch_PP-OCRv4_det_infer.onnx`,
      size: 4745517,
      sha256: "d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9",
      type: "binary",
    }),
    Object.freeze({
      key: "rec",
      name: "ch_PP-OCRv4_rec_infer.onnx",
      url: `${R2_OCR_MODEL_BASE}/ch_PP-OCRv4_rec_infer.onnx`,
      size: 10857958,
      sha256: "48fc40f24f6d2a207a2b1091d3437eb3cc3eb6b676dc3ef9c37384005483683b",
      type: "binary",
    }),
    Object.freeze({
      key: "dict",
      name: "ppocr_keys_v1.txt",
      url: `${R2_OCR_MODEL_BASE}/ppocr_keys_v1.txt`,
      size: 26250,
      sha256: "a1c84d9bdb9ab29043c58896224d32941783eb821629618416dcb08f12886492",
      type: "text",
    }),
  ]),
  totalSize: 4745517 + 10857958 + 26250,
});

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 检测本机 OPFS 中 PP-OCRv4 模型包是否已完整缓存 */
export async function inspectOcrModelCache() {
  if (!isOpfsSupported()) {
    return {
      supported: false,
      cached: false,
      cachedBytes: 0,
      totalBytes: OCR_MODEL_PACK.totalSize,
      missingCount: OCR_MODEL_PACK.files.length,
    };
  }

  let cachedBytes = 0;
  let missingCount = 0;
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_OCR_DIR, { create: false });
    for (const item of OCR_MODEL_PACK.files) {
      try {
        const handle = await dir.getFileHandle(item.sha256, { create: false });
        const file = await handle.getFile();
        if (file.size === item.size) {
          cachedBytes += file.size;
        } else {
          missingCount++;
        }
      } catch {
        missingCount++;
      }
    }
  } catch {
    missingCount = OCR_MODEL_PACK.files.length;
  }

  return {
    supported: true,
    cached: missingCount === 0,
    cachedBytes,
    totalBytes: OCR_MODEL_PACK.totalSize,
    missingCount,
  };
}

/** 探测同源 R2 OCR 模型通道是否可访问 */
export async function inspectOcrRemote() {
  try {
    const head = await fetch(OCR_MODEL_PACK.files[0].url, { method: "HEAD", cache: "no-cache" });
    return head.ok;
  } catch {
    return false;
  }
}

async function fetchStreamToBytes(url, expectedSize, { signal, onChunk } = {}) {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`拉取 OCR 模型失败（HTTP ${res.status}）`);
  }
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onChunk?.(buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (expectedSize && total > expectedSize + 1024) {
        throw new Error("OCR 模型体积超出预期上限");
      }
      chunks.push(value);
      onChunk?.(value.byteLength);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** 预下载 PP-OCRv4 中文模型权重并经 SHA-256 校验后写入 OPFS */
export async function prefetchOcrModels({ signal, onProgress } = {}) {
  if (!isOpfsSupported()) {
    throw new Error("当前浏览器不支持 OPFS 本地缓存");
  }

  return navigator.locks.request(LOCK_NAME, { signal }, async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_OCR_DIR, { create: true });

    let completedBytes = 0;
    const missing = [];

    for (const item of OCR_MODEL_PACK.files) {
      try {
        const handle = await dir.getFileHandle(item.sha256, { create: false });
        const file = await handle.getFile();
        if (file.size === item.size) {
          completedBytes += file.size;
          continue;
        }
        await dir.removeEntry(item.sha256).catch(() => {});
      } catch (error) {
        if (error?.name !== "NotFoundError") throw error;
      }
      missing.push(item);
    }

    if (!missing.length) {
      onProgress?.(OCR_MODEL_PACK.totalSize, OCR_MODEL_PACK.totalSize, "done", "");
      return { size: OCR_MODEL_PACK.totalSize, alreadyCached: true };
    }

    onProgress?.(completedBytes, OCR_MODEL_PACK.totalSize, "downloading", missing[0].name);

    for (const item of missing) {
      let fileLoaded = 0;
      const bytes = await fetchStreamToBytes(item.url, item.size, {
        signal,
        onChunk: (delta) => {
          fileLoaded += delta;
          onProgress?.(
            Math.min(OCR_MODEL_PACK.totalSize, completedBytes + fileLoaded),
            OCR_MODEL_PACK.totalSize,
            "downloading",
            item.name,
          );
        },
      });

      if (bytes.byteLength !== item.size) {
        throw new Error(`模型 ${item.name} 下载不完整，请重试`);
      }

      if (globalThis.crypto?.subtle) {
        onProgress?.(
          Math.min(OCR_MODEL_PACK.totalSize, completedBytes + bytes.byteLength),
          OCR_MODEL_PACK.totalSize,
          "verifying",
          item.name,
        );
        const hash = await sha256Hex(bytes);
        if (hash !== item.sha256) {
          throw new Error(`模型 ${item.name} SHA-256 校验未通过`);
        }
      }

      const handle = await dir.getFileHandle(item.sha256, { create: true });
      const writer = await handle.createWritable();
      try {
        await writer.write(bytes);
        await writer.close();
      } catch (error) {
        await writer.abort().catch(() => {});
        await dir.removeEntry(item.sha256).catch(() => {});
        throw error;
      }

      completedBytes += bytes.byteLength;
    }

    onProgress?.(OCR_MODEL_PACK.totalSize, OCR_MODEL_PACK.totalSize, "done", "");
    return { size: OCR_MODEL_PACK.totalSize, alreadyCached: false };
  });
}

/** 读取 PP-OCRv4 模型资产（优先命中 OPFS，未命中则按需拉取并持久化；无 OPFS 时回退内存） */
export async function loadOcrModelAssets({ signal, onProgress } = {}) {
  if (isOpfsSupported()) {
    await prefetchOcrModels({ signal, onProgress });
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_OCR_DIR, { create: false });
    const results = {};
    for (const item of OCR_MODEL_PACK.files) {
      const handle = await dir.getFileHandle(item.sha256, { create: false });
      const file = await handle.getFile();
      results[item.key] =
        item.type === "text" ? await file.text() : new Uint8Array(await file.arrayBuffer());
    }
    return {
      detBytes: results.det,
      recBytes: results.rec,
      dictText: results.dict,
    };
  }

  // 不支持 OPFS 时降级为纯内存只读拉取
  let loaded = 0;
  const results = {};
  for (const item of OCR_MODEL_PACK.files) {
    const bytes = await fetchStreamToBytes(item.url, item.size, {
      signal,
      onChunk: (delta) => {
        loaded += delta;
        onProgress?.(
          Math.min(OCR_MODEL_PACK.totalSize, loaded),
          OCR_MODEL_PACK.totalSize,
          "downloading",
          item.name,
        );
      },
    });
    results[item.key] = item.type === "text" ? new TextDecoder("utf-8").decode(bytes) : bytes;
  }
  onProgress?.(OCR_MODEL_PACK.totalSize, OCR_MODEL_PACK.totalSize, "done", "");
  return {
    detBytes: results.det,
    recBytes: results.rec,
    dictText: results.dict,
  };
}

/** 清除本机 OPFS 中缓存的 PP-OCRv4 模型文件 */
export async function clearOcrModelCache() {
  if (!isOpfsSupported()) return false;
  return navigator.locks.request(LOCK_NAME, async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(OPFS_OCR_DIR, { create: false });
      let removed = false;
      for (const item of OCR_MODEL_PACK.files) {
        try {
          await dir.removeEntry(item.sha256);
          removed = true;
        } catch (error) {
          if (error?.name !== "NotFoundError") throw error;
        }
      }
      return removed;
    } catch (error) {
      if (error?.name === "NotFoundError") return false;
      throw error;
    }
  });
}
