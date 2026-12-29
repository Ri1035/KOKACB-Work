// 内存归档：一次性生成完整 ZIP。适用于小批量、或流式通道不可用时的回退。
// 大文件的打包请用 zip-stream.js，避免全部内容驻留内存。

import {
  SIG_CENTRAL,
  SIG_EOCD,
  buildCentralEntry,
  buildEndRecord,
  buildLocalHeader,
  crc32,
  dosDateTime,
} from "./zip-format.js";

export { crc32 };

/**
 * 生成 ZIP 归档。
 * @param {Array<{ name: string, data: Uint8Array }>} entries
 * @param {{ date?: Date }} [options]
 * @returns {Blob} application/zip
 */
export function createZip(entries, { date = new Date() } = {}) {
  const encoder = new TextEncoder();
  const { time, day } = dosDateTime(date);
  const parts = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const size = entry.data.length;
    const crc = crc32(entry.data);

    const local = buildLocalHeader({ nameBytes, crc, size, time, day });
    const centralEntry = buildCentralEntry({ nameBytes, crc, size, offset, time, day });

    parts.push(local, entry.data);
    central.push(centralEntry);
    offset += local.length + size;
  }

  const centralSize = central.reduce((sum, entry) => sum + entry.length, 0);
  parts.push(
    ...central,
    buildEndRecord({ count: entries.length, centralSize, centralOffset: offset }),
  );

  return new Blob(parts, { type: "application/zip" });
}

/** 读取归档自身的中央目录，用于自检与测试 */
export function readZipDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = bytes.length - 22;
  if (view.getUint32(eocdOffset, true) !== SIG_EOCD) return null;
  const count = view.getUint16(eocdOffset + 10, true);
  const start = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();
  const entries = [];
  let cursor = start;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== SIG_CENTRAL) return null;
    const crc = view.getUint32(cursor + 16, true);
    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    entries.push({ name, crc, size, localOffset });
    cursor +=
      46 + nameLength + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  return entries;
}
