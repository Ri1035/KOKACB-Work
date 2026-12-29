// 浏览器侧转换内核封装：加载 WASM 模块并执行 inspect → convert。
// 这是唯一与 caj2pdf-rust 浏览器包直接耦合的模块，对上只暴露简单契约。

import { convert, inspect, loadModule } from "../../vendor/caj2pdf/browser.mjs";
import { SINK_THRESHOLD_BYTES } from "../config.js";
import { createOutputSink } from "./output.js";

let modulePromise = null;

/** 惰性加载并复用同一个 WebAssembly 模块；失败后允许下次重试 */
export function loadEngine() {
  if (!modulePromise) {
    modulePromise = loadModule().catch((error) => {
      modulePromise = null;
      throw error;
    });
  }
  return modulePromise;
}

/**
 * 转换单个文件。
 * @param {File} file
 * @param {{
 *   signal?: AbortSignal,
 *   update?: (patch: object) => void,
 *   options?: { includeBookmarks?: boolean, allowDamaged?: boolean, useR2Fonts?: boolean, ttknResponse?: string },
 * }} [context]
 * @returns {Promise<{ report: object, blob: Blob, dispose: () => Promise<void> }>}
 */
export async function convertFile(file, { signal, update = () => {}, options = {} } = {}) {
  update({ stage: "加载内核" });
  const wasm = await loadEngine();

  update({ stage: "解析" });
  const info = await inspect(wasm, file, { signal });
  update({ info });

  const output = await createOutputSink(file.size, SINK_THRESHOLD_BYTES);
  update({ stage: "转换", fraction: 0, sink: output.kind, info });

  // 当用户启用 R2 扩展字库时，不传 fonts: false，允许内核在遇到 C8/HN-B 原生文本页时
  // 按需从同源 /caj/vendor/caj2pdf/caj2pdf-fonts-v1.bin（由 Pages Function 代理至 R2）流式拉取并缓存在 OPFS。
  const hnc8 = options.useR2Fonts === false ? { fonts: false } : {};

  let report;
  try {
    report = await convert(wasm, file, output.sink, {
      signal,
      progress: (fraction) => update({ fraction }),
      includeBookmarks: options.includeBookmarks !== false && info.format !== "c8",
      allowDamaged: options.allowDamaged === true,
      ttknResponse: options.ttknResponse || undefined,
      hnc8,
    });
  } catch (error) {
    await output.dispose();
    throw error;
  }

  let blob;
  try {
    blob = await output.finish();
  } catch (error) {
    await output.dispose();
    throw error;
  }

  return { report, blob, dispose: output.dispose };
}
