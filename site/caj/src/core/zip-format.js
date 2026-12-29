// ZIP 格式的共用构件：CRC-32、签名常量与三类记录头的构造。
// 内存归档（zip.js）与流式归档（zip-stream.js）共用，避免两份格式定义漂移。

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export const CRC_INIT = 0xffffffff;

/** 增量计算：按块累加，最后用 crc32Final 收尾 */
export function crc32Update(state, bytes) {
  let c = state;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return c;
}

export function crc32Final(state) {
  return (state ^ CRC_INIT) >>> 0;
}

/** 一次性计算整块数据的 CRC-32（IEEE 802.3） */
export function crc32(bytes) {
  return crc32Final(crc32Update(CRC_INIT, bytes));
}

export const SIG_LOCAL = 0x04034b50;
export const SIG_CENTRAL = 0x02014b50;
export const SIG_EOCD = 0x06054b50;
export const FLAG_UTF8 = 0x0800;
export const METHOD_STORE = 0;
export const VERSION_MADE_BY = 20;

/** ZIP 为单卷、无 Zip64 结构，故存在硬上限 */
export const MAX_ENTRY_BYTES = 0xffffffff;
export const MAX_TOTAL_BYTES = 0xffffffff;
export const MAX_ENTRIES = 0xffff;

/** 时间 → MS-DOS 时间/日期字段 */
export function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** 本地文件头：30 字节固定部分 + 文件名 */
export function buildLocalHeader({ nameBytes, crc, size, time, day }) {
  const header = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, SIG_LOCAL, true);
  view.setUint16(4, VERSION_MADE_BY, true);
  view.setUint16(6, FLAG_UTF8, true);
  view.setUint16(8, METHOD_STORE, true);
  view.setUint16(10, time, true);
  view.setUint16(12, day, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  header.set(nameBytes, 30);
  return header;
}

/** 中央目录条目：46 字节固定部分 + 文件名 */
export function buildCentralEntry({ nameBytes, crc, size, offset, time, day }) {
  const entry = new Uint8Array(46 + nameBytes.length);
  const view = new DataView(entry.buffer);
  view.setUint32(0, SIG_CENTRAL, true);
  view.setUint16(4, VERSION_MADE_BY, true);
  view.setUint16(6, VERSION_MADE_BY, true);
  view.setUint16(8, FLAG_UTF8, true);
  view.setUint16(10, METHOD_STORE, true);
  view.setUint16(12, time, true);
  view.setUint16(14, day, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, nameBytes.length, true);
  view.setUint32(42, offset, true);
  entry.set(nameBytes, 46);
  return entry;
}

/** 中央目录结束记录 */
export function buildEndRecord({ count, centralSize, centralOffset }) {
  const record = new Uint8Array(22);
  const view = new DataView(record.buffer);
  view.setUint32(0, SIG_EOCD, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, centralOffset, true);
  return record;
}
