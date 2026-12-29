// 将 caj2pdf-rust 默认同源字库路径透明映射到 R2 桶中的 58.6 MiB 字库包，
// 突破 Cloudflare Pages 单文件 25 MiB 上限，同时保持上游内核文件零改动。
// R2 仅用于只读分发公共外挂字库，不接收或存储任何用户文件。

import { serveR2Object } from "../../_lib/r2.js";

const FONT_PACK_KEY = "kokacb-work/fonts/caj2pdf-fonts-v1.bin";

export async function onRequest(context) {
  return serveR2Object(context, FONT_PACK_KEY);
}
