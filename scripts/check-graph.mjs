// 校验知识图谱工作台单页（site/graph/index.html）的关键标记与内嵌 JS 语法。
// 用法：node scripts/check-graph.mjs

import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const GRAPH_HTML = join(ROOT, "site", "graph", "index.html");

const html = await readFile(GRAPH_HTML, "utf8");

const requiredTokens = [
  "<!DOCTYPE html>",
  "KOKACB-Work",
  "canvas-2d",
  "canvas-3d",
  "canvas-mind",
  "canvas-notes",
  "G6",
  "ForceGraph3D",
  "MindElixir",
  "../favicon.svg",
];

const missing = requiredTokens.filter((token) => !html.includes(token));
if (missing.length) {
  console.error("知识图谱页面缺少关键标记：", missing.join(", "));
  process.exit(1);
}

// 抽取所有无 src 的内联 script 块做 Node 语法检查
const scriptRe = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi;
const scripts = [];
for (const match of html.matchAll(scriptRe)) {
  const attrs = match[1] || "";
  const isModule = /\btype\s*=\s*["']module["']/i.test(attrs);
  scripts.push({ isModule, code: match[2] });
}

if (!scripts.length) {
  console.error("未在 site/graph/index.html 中找到内联脚本");
  process.exit(1);
}

const dir = await mkdtemp(join(tmpdir(), "kokacb-graph-check-"));
try {
  for (let i = 0; i < scripts.length; i++) {
    const ext = scripts[i].isModule ? ".mjs" : ".js";
    const file = join(dir, `script-${i}${ext}`);
    await writeFile(file, scripts[i].code, "utf8");
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

console.log(`通过：知识图谱工作台校验完成（${scripts.length} 个内联脚本语法无误）`);
