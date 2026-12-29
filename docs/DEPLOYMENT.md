# 部署与 R2 外挂资源说明

## 目标环境

- **托管平台**：Cloudflare Pages（项目名 `kokacb-work`，生产地址 <https://kokacb-work.pages.dev>）
- **静态产物目录**：`site/`（零构建，直接托管）
- **Pages Functions 目录**：`functions/`（自动随 Pages 部署）
- **R2 存储桶绑定**：`R2_BUCKET` → `vectorkit-models`（严格只读隔离于 `kokacb-work/` 前缀，绝不存储用户文件）

## 路径级响应头策略（`site/_headers`）

- `/*`：默认下发 `Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`、`Cross-Origin-Resource-Policy: same-origin` 与基础安全头，确保首页 `/`（CAJ → PDF）启用 `SharedArrayBuffer`。
- `/graph` 与 `/graph/*`：使用 `!` 剥离 COOP/COEP/CORP，确保知识图谱外部依赖与自定义节点图片正常加载。

## R2 只读外挂通道

- `/vendor/caj2pdf/caj2pdf-fonts-v1.bin` → 映射到 R2 `kokacb-work/fonts/caj2pdf-fonts-v1.bin`（58.6 MiB，供首页右侧缓存面板预下载或转换 C8/HN-B 文本页时按需写入本机 OPFS）。
- `/r2/<subpath>` → 映射到 R2 `kokacb-work/<subpath>`（只读、支持 `Range` 分片与 `ETag` 304 协商缓存）。

## 发布命令

```sh
npm run verify
npm run deploy
```
