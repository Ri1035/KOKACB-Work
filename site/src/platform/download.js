// 单文件下载。

import { saveBlob } from "./save.js";

/**
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadBlob(blob, filename) {
  saveBlob(blob, filename);
}
