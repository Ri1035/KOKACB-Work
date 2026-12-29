// 归档打包：优先流式写入 OPFS 磁盘，内存占用与总大小无关；
// OPFS 不可用（或配额不足）时回退为内存累积，功能不降级。

import { zipStream } from "../core/zip-stream.js";
import { saveBlob } from "./save.js";

/** OPFS 临时归档在下载开始后保留的时间，供浏览器异步读取 */
const CLEANUP_DELAY_MS = 30000;

async function removeQuietly(root, name) {
  try {
    await root.removeEntry(name);
  } catch {
    // 已被回收或不存在，忽略
  }
}

async function writeArchiveToOpfs(entries, filename, storage, onSave, cleanupDelayMs, onProgress) {
  const root = await storage.getDirectory();
  const name = `caj2pdf-archive-${crypto.randomUUID()}.zip`;
  const handle = await root.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  const writer = writable.getWriter();

  try {
    for await (const chunk of zipStream(entries, { onProgress })) await writer.write(chunk);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    await removeQuietly(root, name);
    throw error;
  }

  const file = await handle.getFile();
  onSave(file, filename);
  setTimeout(() => removeQuietly(root, name), cleanupDelayMs);
  return { mode: "opfs", bytes: file.size, entries: entries.length };
}

/**
 * 把若干结果打包为 ZIP 并触发下载。
 * @param {Array<{ name: string, blob: Blob }>} items
 * @param {string} filename
 * @param {{ storage?: object, onSave?: (blob: Blob, name: string) => void, cleanupDelayMs?: number, onProgress?: (written: number, total: number) => void }} [options]
 */
export async function saveArchive(items, filename, options = {}) {
  const storage = options.storage ?? globalThis.navigator?.storage;
  const onSave = options.onSave ?? saveBlob;
  const cleanupDelayMs = options.cleanupDelayMs ?? CLEANUP_DELAY_MS;
  const onProgress = options.onProgress;
  const entries = items.map(({ name, blob }) => ({
    name,
    size: blob.size,
    chunks: () => blob.stream(),
  }));

  if (typeof storage?.getDirectory === "function") {
    try {
      return await writeArchiveToOpfs(
        entries,
        filename,
        storage,
        onSave,
        cleanupDelayMs,
        onProgress,
      );
    } catch (error) {
      // 资源上限类错误必须暴露给用户；其余为存储不可用，退回内存
      if (error?.code?.startsWith("ZIP_")) throw error;
    }
  }

  const chunks = [];
  for await (const chunk of zipStream(entries, { onProgress })) chunks.push(chunk);
  const blob = new Blob(chunks, { type: "application/zip" });
  onSave(blob, filename);
  return { mode: "memory", bytes: blob.size, entries: entries.length };
}
