# 开发计划与进度

## v1.0（当前版本）

- [x] 搭建零构建静态架构 + Biome 检查链 + 跨平台本地预览服务
- [x] 迁入知识图谱工作台（`/graph/`）与 CAJ → PDF（`/caj/`）并实现跨工具导航
- [x] 全站统一 `graph-studio` 设计 Token 与跨页面主题同步
- [x] 接入自定义品牌图标 `favicon.svg` 及衍生多端图标
- [x] 实施路径级 COOP/COEP 隔离，确保 `/caj/` 支持 `SharedArrayBuffer` 且 `/graph/` 外链正常
- [x] 搭建 Cloudflare Pages Functions 同源 R2 只读代理，挂载 `caj2pdf-fonts-v1.bin` 解锁 C8/HN-B 并预留 `/r2/models/` 模型清单
- [x] 补齐单元测试、内核集成测试、R2 代理测试、水印与凭据防泄露扫描

## 后续候选（v1.1+）

- [ ] 通过 `/r2/models/` 接入浏览器端轻量模型（如本地 OCR 或 PDF 文本抽知识图谱节点）
- [ ] 在 `/caj/` 队列中增加转换后直接查看大纲并一键生成思维导图/图谱草稿的联动能力
- [ ] 视后续工具扩展情况评估图谱模块按需拆分与本地字体子集统一
