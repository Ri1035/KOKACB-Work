// 流式归档：逐块生成 ZIP，内存占用与总大小无关。
// 每个条目先流式算一遍 CRC，再流式写出；参考数据需能被重复读取（Blob 可重复 stream）。
// 采用 store 模式，不做压缩；输出与内存归档逐字节一致。

import {
  CRC_INIT,
  MAX_ENTRIES,
  MAX_ENTRY_BYTES,
  MAX_TOTAL_BYTES,
  buildCentralEntry,
  buildEndRecord,
  buildLocalHeader,
  crc32Final,
  crc32Update,
  dosDateTime,
} from "./zip-format.js";

function limitError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** 流式计算一个条目的 CRC */
async function crcOf(chunks) {
  let state = CRC_INIT;
  for await (const chunk of chunks()) state = crc32Update(state, chunk);
  return crc32Final(state);
}

/**
 * 逐块产出 ZIP 字节。
 * @param {Array<{ name: string, size: number, chunks: () => AsyncIterable<Uint8Array> }>} entries
 *   `chunks` 必须每次调用都返回一个从头开始的新的可迭代对象。
 * @param {{ date?: Date, onProgress?: (written: number, total: number) => void }} [options]
 * @returns {AsyncGenerator<Uint8Array>}
 */
export async function* zipStream(entries, { date = new Date(), onProgress } = {}) {
  if (entries.length > MAX_ENTRIES) {
    throw limitError(
      `归档条目过多：${entries.length} 个，上限 ${MAX_ENTRIES}`,
      "ZIP_TOO_MANY_ENTRIES",
    );
  }

  const encoder = new TextEncoder();
  const { time, day } = dosDateTime(date);
  const nameBytesList = entries.map((entry) => encoder.encode(entry.name));
  const central = [];
  let offset = 0;

  // 预算总字节，供进度使用：结束记录 + 每条本地头/数据/中央目录条目
  const plannedTotal =
    22 +
    entries.reduce(
      (sum, entry, index) =>
        sum + 30 + nameBytesList[index].length + entry.size + 46 + nameBytesList[index].length,
      0,
    );
  let emitted = 0;
  const report = () => onProgress?.(emitted, plannedTotal);

  for (const [index, entry] of entries.entries()) {
    if (!Number.isInteger(entry.size) || entry.size < 0 || entry.size > MAX_ENTRY_BYTES) {
      throw limitError(`单个条目过大：${entry.name}`, "ZIP_TOO_LARGE");
    }
    const nameBytes = nameBytesList[index];
    const crc = await crcOf(entry.chunks);
    const local = buildLocalHeader({ nameBytes, crc, size: entry.size, time, day });

    if (offset + local.length + entry.size > MAX_TOTAL_BYTES) {
      // 在写出数据之前拒绝，避免产出半截归档
      throw limitError("归档总长度超过 4 GiB，暂不支持", "ZIP_TOO_LARGE");
    }

    yield local;
    emitted += local.length;
    report();

    let written = 0;
    for await (const chunk of entry.chunks()) {
      written += chunk.length;
      yield chunk;
      emitted += chunk.length;
      report();
    }
    if (written !== entry.size) {
      throw limitError(`条目长度与声明不符：${entry.name}`, "ZIP_SIZE_MISMATCH");
    }

    central.push(buildCentralEntry({ nameBytes, crc, size: entry.size, offset, time, day }));
    offset += local.length + entry.size;
  }

  const centralSize = central.reduce((sum, record) => sum + record.length, 0);
  for (const record of central) {
    yield record;
    emitted += record.length;
  }
  yield buildEndRecord({ count: entries.length, centralSize, centralOffset: offset });
  emitted += 22;
  report();
}
