// 扫描全仓库，防止令牌、私钥等敏感凭据意外写入代码或配置。
// 用法：node scripts/check-secrets.mjs

import { readFile, readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SKIP_DIRS = new Set(["node_modules", ".git", ".wrangler", "_tmp", "graph-studio", "caj2pdf"]);
const SKIP_FILES = new Set(["scripts/check-secrets.mjs", "package-lock.json"]);

const SECRET_PATTERNS = [
  { name: "GitHub Token", re: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { name: "GitHub Fine-Grained Token", re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: "Cloudflare Token", re: /\bcf[ua]t_[A-Za-z0-9_-]{20,}\b/ },
  { name: "Private Key Block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

const TEXT_EXT = /\.(m?js|cjs|ts|html|css|md|json|jsonc|yml|yaml|txt|xml|toml)$/i;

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
    for (const { name, re } of SECRET_PATTERNS) {
      if (re.test(line)) {
        hits.push(`${rel}:${index + 1}  [${name}]`);
        break;
      }
    }
  });
}

if (hits.length) {
  console.error(`发现 ${hits.length} 处疑似敏感凭据：`);
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}

console.log(`通过：已扫描 ${files.length} 个文件，未发现凭据泄露`);
