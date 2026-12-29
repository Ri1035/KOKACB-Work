// 站点级常量：统一引用全站版本源，定义并发度、暂存阈值与格式标签。

import { VERSION } from "../../shared/version.js";

export { VERSION };

/** 同时进行的转换数量。WASM 转换是 CPU 密集任务，并发过高会互相抢占。 */
export const CONCURRENCY = 2;

/** 单批入队上限。结果会驻留内存直到清空，过多会拖垮移动端。 */
export const MAX_BATCH = 100;

/** 超过该体积的输出改走 OPFS 磁盘暂存，避免全部驻留内存 */
export const SINK_THRESHOLD_BYTES = 64 * 1024 * 1024;

/** 内核可识别的格式签名 → 人类可读标签 */
export const FORMAT_LABEL = {
  caj: "CAJ",
  kdh: "KDH",
  pdf: "PDF",
  hn: "HN-A",
  c8: "C8 / HN-B",
  nh: "NH",
  teb: "TEB",
  caa: "CAA",
};

/** 内核错误码 → 中文说明 */
export const ERROR_TEXT = {
  UNSUPPORTED_FORMAT: "不是受支持的文档格式（支持 PDF / CAJ / KDH / HN / C8）",
  MALFORMED_CAJ: "CAJ 结构损坏或不完整",
  MALFORMED_KDH: "KDH 结构损坏或不完整",
  MALFORMED_PDF: "PDF 结构损坏",
  ENCRYPTED_PDF: "PDF 已加密，无法读取",
  UNSUPPORTED_PDF_FEATURE: "PDF 使用了当前不支持的特性",
  AMBIGUOUS_PDF_REPAIR: "PDF 修复结果不确定",
  TRUNCATED_INPUT: "文件被截断或读取中断",
  LIMIT_EXCEEDED: "超出资源上限",
  PDF_LIMIT_EXCEEDED: "超出 PDF 资源上限",
  CAJ_LIMIT_EXCEEDED: "超出 CAJ 资源上限",
  HNC8: "HN / C8 文档解析失败",
  IO: "读取文件时发生 I/O 错误",
  CANCELLED: "已取消",
  RANDOM_ACCESS_REQUIRED: "当前浏览器不支持所需的临时存储",
  INVALID_INPUT: "输入内容无效",
  ZIP_TOO_LARGE: "归档超出 ZIP 单卷上限（4 GiB），请分批下载",
  ZIP_TOO_MANY_ENTRIES: "归档条目超过 65,535 个，请分批下载",
  ZIP_SIZE_MISMATCH: "归档条目长度与声明不一致",
};

/** TTKN 响应值必须是 32 位十六进制 ASCII，且区分大小写 */
export const TTKN_PATTERN = /^[0-9a-fA-F]{32}$/;
