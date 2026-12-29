// 纯函数工具：字节格式化、输出命名、错误归一化。不依赖 DOM 与浏览器 API。

import { ERROR_TEXT, FORMAT_LABEL } from "../config.js";

/** 字节数 → 人类可读字符串 */
export function humanBytes(value) {
  let n = Number(value) || 0;
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  const digits = i === 0 ? 0 : n < 10 ? 1 : 0;
  return `${n.toFixed(digits)} ${units[i]}`;
}

/** 输入文件名 → 输出 PDF 文件名 */
export function outputName(name) {
  return name.replace(/\.[^./\\]+$/, "") + ".pdf";
}

/** 计算本批可接受的条目数，超出部分计入 skipped */
export function clampBatch(existing, incoming, limit) {
  const room = Math.max(0, limit - existing);
  return { accepted: Math.min(incoming, room), skipped: Math.max(0, incoming - room) };
}

/** 同名条目去重：`a.pdf`、`a (2).pdf`、`a (3).pdf` */
export function uniqueNames(names) {
  // 必须与「已生成的名字」全局比对：否则 `a.pdf`、`a.pdf`、`a (2).pdf`
  // 会产出两个 `a (2).pdf`，解压时互相覆盖。
  const used = new Set();
  return names.map((name) => {
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : "";
    let index = 2;
    let candidate = `${stem} (${index})${extension}`;
    while (used.has(candidate)) {
      index += 1;
      candidate = `${stem} (${index})${extension}`;
    }
    used.add(candidate);
    return candidate;
  });
}

/** 格式标签，未知格式回退到原始值 */
export function formatLabel(format) {
  if (!format) return "未知";
  return FORMAT_LABEL[format] || String(format).toUpperCase();
}

/** 错误对象 → { code, text, detail }，detail 保留内核的定位信息 */
export function errorInfo(error) {
  // 普通 Error 的 name 恒为 "Error"，对用户无意义，统一归为 UNKNOWN
  const name = error?.name && error.name !== "Error" ? error.name : null;
  const code = error?.code || name || "UNKNOWN";
  const detail = error?.message || String(error ?? "");
  return {
    code,
    text: ERROR_TEXT[code] || "转换失败",
    detail,
  };
}

/** 时间戳 → 压缩包文件名，形如 caj2pdf-batch-20261017-0935.zip */
export function batchFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
  return `caj2pdf-batch-${stamp}.zip`;
}
