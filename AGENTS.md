# 协作与开发规范

## 1. 架构原则

- **纯静态零后端核心**：用户文档与图谱数据始终在浏览器本地处理，不上传第三方处理服务器。
- **分层隔离**：`site/caj/src/core/` 禁止依赖 `window`、`document`、`navigator`，确保纯逻辑可在 Node 中直接单测；`site/caj/vendor/caj2pdf/` 原样托管上游构建产物，通过 `npm run sync:vendor` 校验一致性。
- **同源隔离边界**：仅 `/caj` 与 `/caj/*` 下发 `COOP: same-origin` 与 `COEP: require-corp`；全局 `/*` 不得开启 `COEP`，以免拦截 `/graph/` 的外部依赖。
- **R2 命名空间隔离**：Cloudflare Pages Functions 仅允许只读访问 R2 桶 `kokacb-work/` 前缀，禁止越权访问其他业务前缀。

## 2. 版本与提交规范

- 版本号严格采用两段式：`v1.0` → `v1.9` → `v2.0`，次版本逢十进一，禁止多段版本号。
- 单一版本源位于 `site/shared/version.js`；发布新版本须同步更新 `site/shared/version.js`、`site/graph/index.html`、`CHANGELOG.md`、`TODO.md`，并经 `npm test` 守门通过。
- 页面、代码与注释中禁止出现任何生成署名或水印标识。
- 所有令牌与密钥严禁写入仓库文件、配置或提交历史，仅通过环境变量或平台 Secret 注入。

## 3. 交付验证门槛

每次变更交付前须运行并确认通过：

```sh
npm run verify
```

涉及页面交互、样式或部署调整时，须使用真实浏览器完成关键路径冒烟验证。
