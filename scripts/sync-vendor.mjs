// 校验站点托管的 caj2pdf-rust 内核资源与 node_modules 中的上游版本一致。
// 用法：node scripts/sync-vendor.mjs [--write]

import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SOURCE = join(ROOT, "node_modules", "caj2pdf-rust");
const TARGET = join(ROOT, "site", "caj", "vendor", "caj2pdf");

const ENTRIES = [
  "browser.mjs",
  "io.mjs",
  "caj2pdf_wasm.wasm",
  "internal/bundled-fonts.mjs",
  "internal/font-pack.mjs",
  "internal/run.mjs",
  "internal/spool-write.mjs",
  "internal/worker.mjs",
];

const write = process.argv.includes("--write");

async function digest(filePath) {
  try {
    const bytes = await readFile(filePath);
    return createHash("sha256").update(bytes).digest("hex");
  } catch {
    return null;
  }
}

async function main() {
  let drifted = 0;
  let missing = 0;

  for (const entry of ENTRIES) {
    const sourcePath = join(SOURCE, entry);
    const targetPath = join(TARGET, entry);
    const sourceHash = await digest(sourcePath);
    if (!sourceHash) {
      console.error(`缺少上游资源：${relative(ROOT, sourcePath)}`);
      missing += 1;
      continue;
    }
    const targetHash = await digest(targetPath);
    if (targetHash === sourceHash) continue;

    drifted += 1;
    const reason = targetHash ? "内容不一致" : "尚未复制";
    if (write) {
      await mkdir(dirname(targetPath), { recursive: true });
      await copyFile(sourcePath, targetPath);
      console.log(`已同步 ${entry}（${reason}）`);
    } else {
      console.error(`漂移 ${entry}（${reason}）`);
    }
  }

  try {
    const extra = (await readdir(TARGET, { recursive: true })).filter((name) => {
      const normalized = name.replaceAll("\\", "/");
      return normalized.endsWith(".mjs") || normalized.endsWith(".wasm");
    });
    for (const name of extra) {
      if (!ENTRIES.includes(name.replaceAll("\\", "/"))) {
        console.warn(`提示：站点中存在未登记的资源 ${name}`);
      }
    }
  } catch {
    // TARGET 尚未创建时由上文 drifted 统一汇报
  }

  if (missing) {
    console.error(`失败：${missing} 个上游资源缺失`);
    process.exit(2);
  }
  if (write) {
    console.log(`同步完成：${ENTRIES.length - drifted} 个一致，${drifted} 个已写入`);
    return;
  }
  if (drifted) {
    console.error(`失败：${drifted} 个资源与上游不一致，运行 npm run sync:vendor -- --write 修复`);
    process.exit(1);
  }
  console.log(`一致：${ENTRIES.length} 个上游内核资源校验通过`);
}

await main();
