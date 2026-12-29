# KOKACB-Work

面向知识梳理与文献处理的纯浏览器本地工作台集合。所有核心计算与文档转换均在浏览器本地完成，文件不上传服务器，支持 Cloudflare R2 同源大文件与模型按需分发。

在线使用：<https://kokacb-work.pages.dev>

## 内置工具

| 路由 | 工具 | 核心技术 |
| --- | --- | --- |
| `/` | 工作台门户 | 原生 HTML / CSS / ES 模块，本地图谱记录摘要与 R2 扩展资源检测 |
| `/graph/` | 知识图谱工作台 | G6（2D）+ 3d-force-graph（3D）+ MindElixir（思维导图）+ 笔记大纲，4 套主题与自定义主题，localStorage 持久化 |
| `/caj/` | CAJ → PDF 批量转换 | [caj2pdf-rust](https://github.com/rwv/caj2pdf-rust) WebAssembly 内核 + OPFS 磁盘暂存 + 流式 ZIP + R2 同源字库按需解锁 C8/HN-B |
| `/r2/*` | R2 同源扩展通道 | Cloudflare Pages Functions 代理 `vectorkit-models` 桶内 `kokacb-work/` 前缀，支持 Range 分片、ETag 与 `COEP: require-corp` 兼容 |

## 工程与开发

本项目采用 **零构建静态架构 + Rust 驱动检查器（Biome）**：

```sh
npm install
npm run dev       # 本地预览 http://127.0.0.1:8082/（按路径精准模拟 COOP/COEP）
npm run verify    # 一键运行 Biome 检查 + 图谱语法检查 + 内核校验 + 水印/凭据扫描 + 全量单测
npm run deploy    # 部署至 Cloudflare Pages（需配置 CLOUDFLARE_API_TOKEN 与 CLOUDFLARE_ACCOUNT_ID）
```

## 目录结构

```text
KOKACB-Work/
├── site/                    # 纯静态站点根目录（Cloudflare Pages 直接托管）
│   ├── index.html           # 统一门户首页
│   ├── 404.html             # 全站统一 404 页
│   ├── _headers             # 路径级安全头（仅 /caj/* 启用 COOP/COEP）
│   ├── _redirects           # 目录路径规范
│   ├── favicon.svg          # 统一品牌图标
│   ├── shared/              # 全站单一版本源、主题同步与共享设计 Token
│   ├── graph/               # 知识图谱工作台
│   └── caj/                 # CAJ → PDF（core / platform / ui / vendor WASM）
├── functions/               # Cloudflare Pages Functions（R2 同源代理与 C8/HN-B 字库分发）
├── scripts/                 # 本地服务、内核一致性、语法、水印与凭据防泄露守门脚本
├── tests/                   # node:test 单元、内核集成、R2 代理与结构守门测试
├── wrangler.jsonc           # Cloudflare Pages + R2 绑定配置
└── biome.json               # Biome 格式化与静态检查配置
```

## 版本规则

版本号采用两段式：`v1.0` 起步，次版本逢十进一（`v1.0` → `v1.9` → `v2.0`），见 [CHANGELOG.md](CHANGELOG.md)。

## 许可与归属

- 本项目源码采用 [MIT License](LICENSE) 发布。
- CAJ 转换内核来自 [rwv/caj2pdf-rust](https://github.com/rwv/caj2pdf-rust)（MIT）；CAJ 为同方知网（CNKI）文档格式，本项目与其无关联。
- 开发者：KOKA（独立开发者）。
