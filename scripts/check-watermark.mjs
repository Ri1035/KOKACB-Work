// 扫描全仓库文本文件中不应出现的生成署名与水印表述。
// 用法：node scripts/check-watermark.mjs

import { readFile, readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SKIP_DIRS = new Set(["node_modules", ".git", ".wrangler", "_tmp", "graph-studio", "caj2pdf"]);
const SKIP_FILES = new Set(["scripts/check-watermark.mjs", "package-lock.json"]);

const PATTERNS = [
  /由\s*AI\s*(生成|创作|撰写)/i,
  /本(文|页面|项目|站)由\s*(AI|人工智能)/i,
  /AI[- ]?generated/i,
  /generated\s+by\s+(an?\s+)?(AI|ChatGPT|Claude|Copilot|Gemini|Antigravity|Cursor)/i,
  /co-authored-by:.*(claude|copilot|chatgpt|gpt-|gemini|cursor|antigravity)/i,
  /AI\s*Agent\s*协作开发/i,
  /powered\s+by\s+(claude|chatgpt|copilot|gemini|antigravity)/i,
  /created\s+with\s+(claude|chatgpt|copilot|gemini|antigravity)/i,
];

const TEXT_EXT = /\.(m?js|cjs|ts|html|css|md|json|jsonc|yml|yaml|txt|xml|svg)$/i;

async function walk(dir, found = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) await walk(fullPath, found);
    else if (TEXT_EXT.test(entry.name)) found.push(fullPath);
  }
  return found;
}

const files = await walk(ROOT);
const hits = [];

for (const file of files) {
  const rel = relative(ROOT, file).replaceAll("\\", "/");
  if (SKIP_FILES.has(rel)) continue;
  const content = await readFile(file, "utf8");
  content.split("\n").forEach((line, index) => {
    for (const pattern of PATTERNS) {
      if (pattern.test(line)) {
        hits.push(`${rel}:${index + 1}  ${line.trim().slice(0, 100)}`);
        break;
      }
    }
  });
}

if (hits.length) {
  console.error(`发现 ${hits.length} 处水印或生成署名表述：`);
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}

console.log(`通过：已扫描 ${files.length} 个文件，未发现任何水印或生成署名`);
