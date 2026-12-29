# 部署与 R2 资源挂载说明

## 目标环境

- **托管平台**：Cloudflare Pages（项目名 `kokacb-work`，生产地址 <https://kokacb-work.pages.dev>）
- **静态产物目录**：`site/`（零构建，直接托管）
- **Pages Functions 目录**：`functions/`（自动随 Pages 部署）
- **R2 存储桶绑定**：`R2_BUCKET` → `vectorkit-models`（严格隔离于 `kokacb-work/` 前缀）

## 路径级响应头策略（`site/_headers`）

- `/*`：仅下发基础安全头（`nosniff`、`no-referrer`、`Permissions-Policy`），不下发 `COEP`，保障 `/graph/` 的外部 CDN 脚本与自定义图片不受拦截。
- `/caj` 与 `/caj/*`：下发 `Cross-Origin-Opener-Policy: same-origin` 与 `Cross-Origin-Embedder-Policy: require-corp`，启用 `SharedArrayBuffer` 实现 WASM sink 背压与优雅取消。
- `/shared/*`、`/favicon.*`、`/caj/fonts/*`、`/caj/vendor/*`：显式下发 `Cross-Origin-Resource-Policy: same-origin`，确保在 `/caj/` 隔离环境下畅通加载。

## R2 同源通道与模型外挂

- `/caj/vendor/caj2pdf/caj2pdf-fonts-v1.bin` → 映射到 R2 `kokacb-work/fonts/caj2pdf-fonts-v1.bin`（58.6 MiB，供 C8/HN-B 原生文本页按需下载并缓存在浏览器 OPFS）。
- `/r2/<subpath>` → 映射到 R2 `kokacb-work/<subpath>`（只读、支持 `Range` 分片与 `ETag` 304 协商缓存）。
- 新增外挂浏览器模型（ONNX / WebLLM 等）：
  1. 将模型文件上传至 R2 桶 `vectorkit-models` 的 `kokacb-work/models/<name>/` 路径；
  2. 更新 `kokacb-work/models/manifest.json` 登记名称、路径、运行时类型与体积；
  3. 门户首页将自动读取 `/r2/models/manifest.json` 展示该外挂模型状态。

## 凭据与发布

部署依赖以下环境变量（绝不写入仓库）：

| 变量 | 说明 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | 具备 Cloudflare Pages Edit 与 R2 Object Write 权限 |
| `CLOUDFLARE_ACCOUNT_ID` | 目标 Cloudflare 账户 ID |

发布前本地完整校验并部署：

```sh
npm run verify
npm run deploy
```
