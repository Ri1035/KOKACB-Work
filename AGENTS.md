# 协作与开发规范

## 1. 架构原则

- **纯前端零后端核心**：用户文档与图谱数据始终在浏览器本地处理，不上传第三方处理服务器。
- **双工具独立**：首页 `/`（CAJ → PDF）与 `/graph/`（知识图谱工作台）相互独立，不做强耦合联动。
- **R2 只读外挂边界**：Cloudflare Pages Functions 仅允许只读访问 R2 桶 `kokacb-work/` 前缀，仅用于分发公共字库与开源模型权重，严禁写入或存储任何用户文件。
- **分层隔离**：`site/src/core/` 禁止依赖 `window`、`document`、`navigator`，确保纯逻辑可在 Node 中直接单测；`site/vendor/caj2pdf/` 原样托管上游构建产物，通过 `npm run sync:vendor` 校验一致性。
- **同源隔离边界**：根路径 `/`（CAJ → PDF）下发 `COOP: same-origin` 与 `COEP: require-corp`；`/graph` 与 `/graph/*` 通过 `!` 规则剥离 COOP/COEP，避免拦截外部依赖。
- **默认主题约定**：两工具统一默认明亮主题（`light`），不随设备系统主题自动切换，仅响应用户手动切换。

## 2. 版本与提交规范

- 版本号严格采用两段式：`v1.0` → `v1.9` → `v2.0`，次版本逢十进一，禁止多段版本号。
- 单一版本源位于 `site/shared/version.js`；发布新版本须同步更新 `site/shared/version.js`、`site/graph/index.html`、`CHANGELOG.md`、`TODO.md`，并经 `npm run verify` 守门通过。
- 页面、代码与注释中禁止出现任何生成署名或水印标识。
- 所有令牌与密钥严禁写入仓库文件、配置或提交历史，仅通过环境变量或平台 Secret 注入。

## 3. 交付验证门槛

每次变更交付前须运行并确认通过：

```sh
npm run verify
```

涉及页面交互、样式或部署调整时，须使用真实浏览器完成关键路径冒烟验证。
