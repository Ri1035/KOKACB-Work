// R2 只读外挂资源（C8/HN-B 字库与模型清单）的浏览器 OPFS 缓存管理。
// 与上游 caj2pdf-rust 的 bundled-fonts.mjs 共用同一 OPFS 目录与 SHA-256 文件名，
// 预下载完成后内核可直接命中缓存，无需重复下载。

import { R2_FONT_PACK_URL, R2_MANIFEST_URL } from "../../shared/version.js";
import { FONT_PACK } from "../../vendor/caj2pdf/internal/font-pack.mjs";

const OPFS_DIR_NAME = "caj2pdf-fonts";
const LOCK_NAME = `caj2pdf-fonts-${FONT_PACK.sha256}`;

export const FONT_PACK_META = Object.freeze({
  url: R2_FONT_PACK_URL,
  size: FONT_PACK.size,
  sha256: FONT_PACK.sha256,
});

export function isOpfsSupported() {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.storage?.getDirectory === "function" &&
    typeof navigator.locks?.request === "function"
  );
}

/** 读取本机 OPFS 中是否已缓存完整字库包 */
export async function inspectFontCache() {
  if (!isOpfsSupported()) {
    return { supported: false, cached: false, size: 0, expectedSize: FONT_PACK.size };
  }
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: false });
    const handle = await dir.getFileHandle(FONT_PACK.sha256, { create: false });
    const file = await handle.getFile();
    const valid = file.size === FONT_PACK.size;
    return {
      supported: true,
      cached: valid,
      size: file.size,
      expectedSize: FONT_PACK.size,
    };
  } catch (error) {
    if (error?.name === "NotFoundError") {
      return { supported: true, cached: false, size: 0, expectedSize: FONT_PACK.size };
    }
    return { supported: true, cached: false, size: 0, expectedSize: FONT_PACK.size };
  }
}

/** 估算当前源站本机浏览器存储占用与配额（OPFS + CacheStorage） */
export async function inspectStorageQuota() {
  if (typeof navigator === "undefined" || typeof navigator.storage?.estimate !== "function") {
    return null;
  }
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}

/** 探测 R2 远端同源字库通道与外挂模型清单（只读） */
export async function inspectRemoteExtensions() {
  let fontRemoteReady = false;
  let manifest = null;

  try {
    const head = await fetch(R2_FONT_PACK_URL, { method: "HEAD", cache: "no-cache" });
    fontRemoteReady = head.ok;
  } catch {
    fontRemoteReady = false;
  }

  try {
    const res = await fetch(R2_MANIFEST_URL, { cache: "no-cache" });
    if (res.ok) manifest = await res.json();
  } catch {
    manifest = null;
  }

  return {
    fontRemoteReady,
    vendor: Array.isArray(manifest?.vendor) ? manifest.vendor : [],
    models: Array.isArray(manifest?.models) ? manifest.models : [],
  };
}

async function sha256Hex(blob) {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 从同源 R2 通道流式预下载 58.6 MiB 字库包，校验 SHA-256 后写入 OPFS */
export async function prefetchFontPack({ signal, onProgress } = {}) {
  if (!isOpfsSupported()) {
    throw new Error("当前浏览器不支持 OPFS 本地缓存");
  }

  return navigator.locks.request(LOCK_NAME, { signal }, async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });

    try {
      const existing = await dir.getFileHandle(FONT_PACK.sha256);
      const file = await existing.getFile();
      if (file.size === FONT_PACK.size) {
        onProgress?.(file.size, FONT_PACK.size, "done");
        return { size: file.size, alreadyCached: true };
      }
      await dir.removeEntry(FONT_PACK.sha256);
    } catch (error) {
      if (error?.name !== "NotFoundError") throw error;
    }

    const response = await fetch(R2_FONT_PACK_URL, { signal });
    if (!response.ok || !response.body) {
      throw new Error(`拉取字库失败（HTTP ${response.status}）`);
    }

    const handle = await dir.getFileHandle(FONT_PACK.sha256, { create: true });
    const writer = await handle.createWritable();
    const reader = response.body.getReader();
    let written = 0;

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        written += value.byteLength;
        if (written > FONT_PACK.size) {
          throw new Error("字库体积超出预期上限");
        }
        await writer.write(value);
        onProgress?.(written, FONT_PACK.size, "downloading");
      }
      if (written !== FONT_PACK.size) {
        throw new Error("字库下载不完整，请重试");
      }
      await writer.close();

      if (globalThis.crypto?.subtle) {
        onProgress?.(written, FONT_PACK.size, "verifying");
        const saved = await handle.getFile();
        const hash = await sha256Hex(saved);
        if (hash !== FONT_PACK.sha256) {
          await dir.removeEntry(FONT_PACK.sha256);
          throw new Error("字库 SHA-256 校验未通过，已清理损坏缓存");
        }
      }

      onProgress?.(FONT_PACK.size, FONT_PACK.size, "done");
      return { size: FONT_PACK.size, alreadyCached: false };
    } catch (error) {
      await reader.cancel().catch(() => {});
      await writer.abort().catch(() => {});
      await dir.removeEntry(FONT_PACK.sha256).catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
  });
}

/** 清除本机 OPFS 中的字库缓存 */
export async function clearFontCache() {
  if (!isOpfsSupported()) return false;
  return navigator.locks.request(LOCK_NAME, async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: false });
      await dir.removeEntry(FONT_PACK.sha256);
      return true;
    } catch (error) {
      if (error?.name === "NotFoundError") return false;
      throw error;
    }
  });
}
