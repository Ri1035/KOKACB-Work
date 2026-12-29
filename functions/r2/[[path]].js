// 同源 R2 资源与模型分发入口：/r2/<subpath> → R2(kokacb-work/<subpath>)

import { resolveScopedKey, serveR2Object } from "../_lib/r2.js";

export async function onRequest(context) {
  const raw = Array.isArray(context.params.path)
    ? context.params.path.join("/")
    : String(context.params.path || "");
  const key = resolveScopedKey(raw);
  if (!key) {
    return new Response("Invalid asset path", { status: 400 });
  }
  return serveR2Object(context, key);
}
