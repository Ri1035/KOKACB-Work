import assert from "node:assert/strict";
import test from "node:test";

import {
  exportGraphToMarkdown,
  exportGraphToMermaid,
  parseMarkdownToGraph,
} from "../site/shared/graph-text.js";

test("exportGraphToMermaid 生成合法的 Mermaid 语法并保留关系标签与孤立节点", () => {
  const mmd = exportGraphToMermaid({
    name: "测试图谱",
    nodes: [
      { id: "a", label: "大语言模型" },
      { id: "b", label: "检索增强" },
      { id: "c", label: "独立模块" },
    ],
    edges: [{ source: "a", target: "b", label: "依赖" }],
  });

  assert.match(mmd, /^graph LR\n/);
  assert.match(mmd, /N1\["大语言模型"\]/);
  assert.match(mmd, /N3\["独立模块"\]/);
  assert.match(mmd, /N1 -->\|"依赖"\| N2/);
});

test("exportGraphToMarkdown 输出带层级缩进、关系前缀与备注的大纲", () => {
  const md = exportGraphToMarkdown({
    name: "研究脉络",
    nodes: [
      { id: "n1", label: "核心主题", desc: "总览" },
      { id: "n2", label: "子方向 A" },
      { id: "n3", label: "细分子项" },
    ],
    edges: [
      { source: "n1", target: "n2", label: "包含" },
      { source: "n2", target: "n3", label: "" },
    ],
  });

  assert.match(md, /^# 研究脉络\n/);
  assert.match(md, /- 核心主题 — 总览/);
  assert.match(md, / {2}- \[包含\] 子方向 A/);
  assert.match(md, / {4}- 细分子项/);
});

test("parseMarkdownToGraph 解析 Markdown 标题与缩进列表并保留关系标签与备注", () => {
  const md = `# 知识体系
- [基础] 数学分析 — 微积分与极限
  - 实变函数
- 线性代数
  - [应用] 矩阵分解
`;
  const g = parseMarkdownToGraph(md, "默认名");
  assert.equal(g.name, "知识体系");
  assert.equal(g.nodes.length, 5);
  assert.equal(g.edges.length, 4);
  const mathNode = g.nodes.find((n) => n.label === "数学分析");
  assert.equal(mathNode?.desc, "微积分与极限");
  assert.ok(g.edges.some((e) => e.label === "基础"));
  assert.ok(g.edges.some((e) => e.label === "应用"));
});

test("parseMarkdownToGraph 自动识别并解析 Mermaid graph/flowchart 源码", () => {
  const mmd = `graph LR
  %% 架构流
  A["前端浏览器"] -->|"只读拉取"| B["Cloudflare R2"]
  B --> C["本地 OPFS 缓存"]
`;
  const g = parseMarkdownToGraph(mmd, "未命名");
  assert.equal(g.nodes.length, 3);
  assert.equal(g.edges.length, 2);
  assert.equal(g.nodes[0].label, "前端浏览器");
  assert.equal(g.edges[0].label, "只读拉取");
});

test("parseMarkdownToGraph 对空文本或无效格式抛出清晰中文提示", () => {
  assert.throws(() => parseMarkdownToGraph("   \n  "), /为空/);
  assert.throws(() => parseMarkdownToGraph("这是一段没有标题也没有列表的纯段落"), /未在文本中识别/);
});
