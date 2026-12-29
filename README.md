# KOKACB-Work

纯浏览器本地运行的效率工具集合，包含 **CAJ → PDF 文档转换**（首页 `/`）与 **知识图谱工作台**（`/graph/`）。所有用户文件与图谱数据均在本地浏览器内处理，不上传服务器；Cloudflare R2 仅用于只读分发公共外挂资源（C8/HN-B 字库与可选开源模型权重），绝不存储用户文件。

在线使用：<https://kokacb-work.pages.dev>

## 内置工具

| 路由 | 工具 | 核心技术 |
| --- | --- | --- |
| `/` | CAJ → PDF 批量转换 | [caj2pdf-rust](https://github.com/rwv/caj2pdf-rust) WebAssembly 内核 + 本机 OPFS 外挂字库缓存 + 流式 ZIP 打包 |
| `/graph/` | 知识图谱工作台 | G6（2D）+ 3d-force-graph（3D）+ MindElixir（思维导图）+ 笔记大纲，可折叠双侧栏，localStorage 本地持久化 |
| `/r2/*` | R2 只读外挂通道 | Cloudflare Pages Functions 代理 `vectorkit-models` 桶内 `kokacb-work/` 前缀，仅分发公共外挂资源 |

## 工程与开发

采用 **零构建静态架构 + Rust 驱动检查器（Biome）**：

```sh
npm install
npm run dev       # 本地预览 http://127.0.0.1:8082/（根路径开启 COOP/COEP，/graph/* 剥离）
npm run verify    # 一键运行 Biome 检查 + 图谱语法 + 内核校验 + 水印/凭据扫描 + 全量单测
npm run deploy    # 部署至 Cloudflare Pages（需环境变量 CLOUDFLARE_API_TOKEN 与 CLOUDFLARE_ACCOUNT_ID）
```

## 目录结构

```text
KOKACB-Work/
├── site/                    # 纯静态站点根目录（Cloudflare Pages 直接托管）
│   ├── index.html           # 首页：CAJ → PDF 文档转换 + 外挂缓存面板
│   ├── styles.css           # 首页样式
│   ├── 404.html             # 全站统一 404 页
│   ├── _headers             # 根路径 COOP/COEP，/graph/* 精确剥离
│   ├── _redirects           # /caj/* → / 兼容重定向
│   ├── favicon.svg          # 统一品牌图标
│   ├── fonts/               # 自托管字体子集
│   ├── src/                 # CAJ 转换核心（core / platform / ui / font-cache）
│   ├── vendor/caj2pdf/      # 上游 WASM 内核原样副本
│   ├── shared/              # 单一版本源、默认明亮主题同步与共享设计 Token
│   └── graph/               # 知识图谱工作台（index.html + assets/）
├── functions/               # Cloudflare Pages Functions（R2 只读外挂字库与模型分发）
├── scripts/                 # 本地服务、内核一致性、语法、水印与凭据防泄露守门脚本
├── tests/                   # node:test 单元、内核集成、R2 代理与结构守门测试
├── wrangler.jsonc           # Cloudflare Pages + R2 绑定配置
└── biome.json               # Biome 格式化与静态检查配置
```

## 版本规则

版本号采用两段式：`v1.0` 起步，次版本逢十进一（`v1.0` → `v1.1` → … → `v1.9` → `v2.0`），见 [CHANGELOG.md](CHANGELOG.md)。

## 许可与归属

- 本项目源码采用 [MIT License](LICENSE) 发布。
- CAJ 转换内核来自 [rwv/caj2pdf-rust](https://github.com/rwv/caj2pdf-rust)（MIT）；CAJ 为同方知网（CNKI）文档格式，本项目与其无关联。
- 开发者：KOKA（独立开发者）。
