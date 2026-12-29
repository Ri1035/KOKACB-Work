// 知识图谱与 Mermaid / Markdown 大纲双向互转纯逻辑模块。
// 零 DOM 依赖，同时支持浏览器 ES Module 动态加载与 Node 单元测试。

function escapeMermaidLabel(text) {
  return String(text ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/"/g, "'")
    .replace(/[|]/g, "｜")
    .trim();
}

/**
 * 将知识图谱序列化为 Mermaid flowchart 源码（兼容 GitHub / Notion / Obsidian）。
 * @param {{ name?: string, nodes?: Array<{ id: string, label?: string }>, edges?: Array<{ source: string, target: string, label?: string }> }} graph
 */
export function exportGraphToMermaid(graph) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];
  const idMap = new Map();
  const lines = ["graph LR"];

  if (graph?.name) {
    lines.push(`  %% ${escapeMermaidLabel(graph.name)}`);
  }

  nodes.forEach((node, index) => {
    const safeId = `N${index + 1}`;
    idMap.set(node.id, safeId);
    const label = escapeMermaidLabel(node.label || node.id || `节点${index + 1}`);
    lines.push(`  ${safeId}["${label}"]`);
  });

  for (const edge of edges) {
    const src = idMap.get(edge.source);
    const dst = idMap.get(edge.target);
    if (!src || !dst) continue;
    const rel = escapeMermaidLabel(edge.label || "");
    if (rel) {
      lines.push(`  ${src} -->|"${rel}"| ${dst}`);
    } else {
      lines.push(`  ${src} --> ${dst}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

/**
 * 将知识图谱导出为结构化 Markdown 缩进大纲。
 * @param {{ name?: string, nodes?: Array<{ id: string, label?: string, desc?: string }>, edges?: Array<{ source: string, target: string, label?: string }> }} graph
 */
export function exportGraphToMarkdown(graph) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];
  const title = String(graph?.name || "知识图谱").trim();

  if (!nodes.length) {
    return `# ${title}\n\n（空图谱）\n`;
  }

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map(nodes.map((n) => [n.id, 0]));
  const adj = new Map(nodes.map((n) => [n.id, []]));

  for (const edge of edges) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    adj.get(edge.source).push({ target: edge.target, label: String(edge.label || "").trim() });
    inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
  }

  const roots = nodes.filter((n) => (inDegree.get(n.id) || 0) === 0);
  if (!roots.length) roots.push(nodes[0]);

  const visited = new Set();
  const lines = [`# ${title}`, ""];

  function dfs(nodeId, depth, edgeLabel) {
    const node = nodeById.get(nodeId);
    if (!node) return;
    const indent = "  ".repeat(depth);
    const name = String(node.label || node.id).trim();
    const relPrefix = edgeLabel ? `[${edgeLabel}] ` : "";
    const desc = String(node.desc || "")
      .replace(/\r?\n+/g, " ")
      .trim();
    const suffix = desc ? ` — ${desc}` : "";

    if (visited.has(nodeId)) {
      lines.push(`${indent}- ${relPrefix}${name}（引用）`);
      return;
    }

    visited.add(nodeId);
    lines.push(`${indent}- ${relPrefix}${name}${suffix}`);
    for (const next of adj.get(nodeId) || []) {
      dfs(next.target, depth + 1, next.label);
    }
  }

  for (const root of roots) {
    if (!visited.has(root.id)) dfs(root.id, 0, "");
  }
  for (const node of nodes) {
    if (!visited.has(node.id)) dfs(node.id, 0, "");
  }

  return `${lines.join("\n")}\n`;
}

/**
 * 将 Markdown 标题/缩进列表大纲或简单 Mermaid 边语法解析为知识图谱数据。
 * 支持：
 * - Markdown 标题（# / ## / ###）与无序/有序缩进列表（- / * / + / 1.），支持 `[关系] 节点名` 写法
 * - Mermaid 常见有向边（`A[甲] -->|关系| B[乙]` 或 `A --> B`）
 * @param {string} rawText
 * @param {string} [fallbackName="导入大纲"]
 */
export function parseMarkdownToGraph(rawText, fallbackName = "导入大纲") {
  const lines = String(rawText ?? "").split(/\r?\n/);
  const trimmedNonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  if (!trimmedNonEmpty.length) {
    throw new Error("文本内容为空，无法生成知识图谱");
  }

  // 检测 Mermaid 语法（graph/flowchart 开头）
  if (/^(?:graph|flowchart)\s+(?:TB|TD|BT|RL|LR)\b/i.test(trimmedNonEmpty[0])) {
    return parseMermaidSource(lines, fallbackName);
  }

  let graphName = String(fallbackName || "导入大纲").replace(/\.(md|markdown|txt)$/i, "");
  const nodes = [];
  const edges = [];
  /** @type {Array<{ level: number, id: string }>} */
  const stack = [];
  let seq = 0;
  let lastHeadingLevel = 0;

  const headingRe = /^(#{1,6})\s+(.+)$/;
  const listRe = /^([ \t]*)(?:[-*+]|\d+[.)])\s+(.+)$/;
  const relPrefixRe = /^\[([^\]]+)\]\s+(.+)$/;

  function pushNode(rawLabel, level, edgeLabel = "") {
    let text = rawLabel.trim();
    let rel = edgeLabel;
    const relMatch = relPrefixRe.exec(text);
    if (relMatch) {
      rel = relMatch[1].trim();
      text = relMatch[2].trim();
    }
    if (!text) return null;

    let label = text;
    let desc = "";
    const splitIdx = text.indexOf(" — ");
    if (splitIdx > 0) {
      label = text.slice(0, splitIdx).trim();
      desc = text.slice(splitIdx + 3).trim();
    }

    const id = `md_n${++seq}`;
    nodes.push({ id, label, desc });

    while (stack.length && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    if (stack.length) {
      edges.push({
        source: stack[stack.length - 1].id,
        target: id,
        label: rel,
      });
    }
    stack.push({ level, id });
    return id;
  }

  let inFence = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !trimmed) continue;

    const hMatch = headingRe.exec(trimmed);
    if (hMatch) {
      const hLevel = hMatch[1].length;
      const hText = hMatch[2].trim();
      if (hLevel === 1 && nodes.length === 0) {
        graphName = hText;
      }
      lastHeadingLevel = hLevel;
      pushNode(hText, hLevel);
      continue;
    }

    const lMatch = listRe.exec(rawLine);
    if (lMatch) {
      const indentRaw = lMatch[1].replace(/\t/g, "  ");
      const indentDepth = Math.floor(indentRaw.length / 2);
      const level = lastHeadingLevel + 1 + indentDepth;
      pushNode(lMatch[2], level);
    }
  }

  if (!nodes.length) {
    throw new Error("未在文本中识别到 Markdown 标题（#）或列表项（- / 1.）");
  }

  return { name: graphName, nodes, edges };
}

function parseMermaidSource(lines, fallbackName) {
  const nodesByKey = new Map();
  const edges = [];
  let graphName = String(fallbackName || "Mermaid 图谱").replace(/\.(mmd|mermaid|md|txt)$/i, "");

  const edgeRe =
    /^([A-Za-z0-9_]+)(?:\s*[\[(]\"?([^\]\)\"]+)\"?[\])])?\s*[-=.]+>(?:\|\"?([^|\"]+)\"?\|)?\s*([A-Za-z0-9_]+)(?:\s*[\[(]\"?([^\]\)\"]+)\"?[\])])?/;
  const nodeOnlyRe = /^([A-Za-z0-9_]+)\s*[\[(]\"?([^\]\)\"]+)\"?[\])]\s*$/;

  function ensureNode(key, label) {
    if (!nodesByKey.has(key)) {
      nodesByKey.set(key, { id: `mm_${key}`, label: label || key, desc: "" });
    } else if (label && nodesByKey.get(key).label === key) {
      nodesByKey.get(key).label = label;
    }
    return nodesByKey.get(key).id;
  }

  for (const rawLine of lines.slice(1)) {
    const trimmed = rawLine.trim().replace(/;$/, "");
    if (!trimmed) continue;
    if (trimmed.startsWith("%%")) {
      const comment = trimmed.replace(/^%%+/, "").trim();
      if (comment && graphName === fallbackName) graphName = comment;
      continue;
    }

    const eMatch = edgeRe.exec(trimmed);
    if (eMatch) {
      const srcId = ensureNode(eMatch[1], eMatch[2]?.trim());
      const dstId = ensureNode(eMatch[4], eMatch[5]?.trim());
      edges.push({ source: srcId, target: dstId, label: (eMatch[3] || "").trim() });
      continue;
    }

    const nMatch = nodeOnlyRe.exec(trimmed);
    if (nMatch) {
      ensureNode(nMatch[1], nMatch[2].trim());
    }
  }

  const nodes = Array.from(nodesByKey.values());
  if (!nodes.length) {
    throw new Error("未在 Mermaid 源码中解析到有效节点或连线");
  }
  return { name: graphName, nodes, edges };
}
