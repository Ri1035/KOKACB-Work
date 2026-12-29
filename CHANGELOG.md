# 更新日志

版本号严格遵循两段式规范：`v1.0` 起步，次版本逢十进一（`v1.0` → `v1.9` → `v2.0`）。

## v1.0 (2026-12-29)

- 整合知识图谱工作台（`/graph/`）与 CAJ → PDF 批量转换工具（`/caj/`），上线统一门户站点 `KOKACB-Work`。
- 全站统一采用现代设计工具深色/明亮/海洋/森林多主题体系（沿用原知识图谱视觉规范），支持跨页面主题自动同步。
- 启用 `1035cb.svg` 为全站统一品牌图标，并配套生成多端 PNG 图标与分享图。
- 实施路径级 `_headers` 隔离策略：仅在 `/caj/*` 启用 `COOP: same-origin` 与 `COEP: require-corp`，保障 WASM `SharedArrayBuffer` 能力的同时避免阻断 `/graph/` 外部资源。
- 新增 Cloudflare Pages Functions 同源 R2 只读流式代理（`/r2/*` 与 `/caj/vendor/caj2pdf/caj2pdf-fonts-v1.bin`），隔离使用 `vectorkit-models` 桶 `kokacb-work/` 命名空间，解锁 C8/HN-B 原生文本页字库并预留外挂模型清单通道。
- 引入 Biome 统一格式化与静态检查，补齐图谱脚本语法检查、上游内核 SHA-256 校验、水印扫描、凭据防泄露扫描及全套 `node:test` 守门用例。
