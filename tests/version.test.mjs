// 全站版本、路由、默认明亮主题、路径级安全头与必备资产守门测试。
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import { SITE_ORIGIN, VERSION } from "../site/shared/version.js";
import { VERSION as CAJ_VERSION } from "../site/src/config.js";

const ROOT = new URL("..", import.meta.url);

test("版本号严格为两段式（禁止多段写法）", () => {
  assert.match(VERSION, /^v\d+\.\d+$/);
  assert.equal(CAJ_VERSION, VERSION, "CAJ 模块必须与全站共享单一版本号");
});

test("CHANGELOG 首条与全站版本一致", async () => {
  const changelog = await readFile(new URL("CHANGELOG.md", ROOT), "utf8");
  const first = changelog.match(/^## (v\d+\.\d+)/m)?.[1];
  assert.equal(first, VERSION, "CHANGELOG 顶部版本应与 shared/version.js 一致");
});

test("两个工具页面均登记版本号节点、统一图标与默认明亮主题", async () => {
  const homeHtml = await readFile(new URL("site/index.html", ROOT), "utf8");
  const graphHtml = await readFile(new URL("site/graph/index.html", ROOT), "utf8");

  for (const [name, html] of [
    ["site/index.html", homeHtml],
    ["site/graph/index.html", graphHtml],
  ]) {
    assert.match(html, /id="version"/, `${name} 应包含 id="version"`);
    assert.match(html, /favicon\.svg/, `${name} 应引用统一图标 favicon.svg`);
    assert.doesNotMatch(html, /prefers-color-scheme/, `${name} 不得自动跟随设备深浅主题`);
  }

  assert.ok(
    graphHtml.includes(`<span class="kw-ver" id="version">${VERSION}</span>`),
    "知识图谱页展示版本号应与全站版本一致",
  );
  assert.match(
    homeHtml,
    /<header[\s\S]*id="btnCopyLlms"[\s\S]*href="\.\/llms\.txt"[\s\S]*<\/header>/,
    "首页顶栏应提供一键复制 AI 提示词按钮与 llms.txt 入口",
  );
  assert.match(graphHtml, /id="btnCopyLlms"/, "图谱页顶栏应提供一键复制 AI 提示词按钮");
  assert.match(homeHtml, /id="fontCacheDownloadBtn"/, "首页应直接展示 R2 外挂缓存管理面板");
  assert.match(homeHtml, /id="storageQuota"/, "首页应展示本机存储配额信息");
  assert.match(homeHtml, /manifest\.webmanifest/, "首页应声明 PWA manifest");
  assert.match(homeHtml, /<details class="info-fold">/, "次要说明应默认折叠");
  assert.match(graphHtml, /id="btnToggleSidebar"/, "图谱页应提供左侧栏折叠按钮");
  assert.match(graphHtml, /id="btnToggleInspector"/, "图谱页应提供右侧属性面板折叠按钮");
  assert.match(graphHtml, /id="btnBackupAll"/, "图谱页应提供全量图谱备份按钮");
  assert.match(graphHtml, /\/r2\/vendor\/graph\/g6\.min\.js/, "图谱页应优先走 R2 同源引擎加载");
  assert.doesNotMatch(graphHtml, /miaoda\.feishu\.cn/, "图谱页已改用同源字体，不应再外链飞书字体");
});

test("站点必备静态与函数文件存在", async () => {
  for (const rel of [
    "site/index.html",
    "site/styles.css",
    "site/404.html",
    "site/favicon.svg",
    "site/manifest.webmanifest",
    "site/sw.js",
    "site/shared/pwa.js",
    "site/shared/llms-copy.js",
    "site/robots.txt",
    "site/sitemap.xml",
    "site/llms.txt",
    "site/_headers",
    "site/_redirects",
    "site/graph/index.html",
    "site/src/platform/font-cache.js",
    "site/src/ui/cache-panel.js",
    "functions/_lib/r2.js",
    "functions/r2/[[path]].js",
    "functions/vendor/caj2pdf/caj2pdf-fonts-v1.bin.js",
    "wrangler.jsonc",
    "biome.json",
    "LICENSE",
  ]) {
    await assert.doesNotReject(stat(new URL(rel, ROOT)), `${rel} 应存在`);
  }
  const sw = await readFile(new URL("site/sw.js", ROOT), "utf8");
  assert.ok(sw.includes(`kokacb-work-${VERSION}`), "Service Worker 缓存名应与全站版本同步");
});

test("_headers 根路径开启 COOP/COEP 并在 /graph/* 剥离，_redirects 兼容旧 /caj 路径", async () => {
  const [headers, redirects] = await Promise.all([
    readFile(new URL("site/_headers", ROOT), "utf8"),
    readFile(new URL("site/_redirects", ROOT), "utf8"),
  ]);
  const blocks = headers.split(/\r?\n\r?\n+/);
  const rootBlock = blocks.find((b) => b.trim().startsWith("/*"));
  const graphBlock = blocks.find((b) => b.trim().startsWith("/graph/*"));
  assert.ok(rootBlock, "应存在 /* 响应头规则");
  assert.ok(graphBlock, "应存在 /graph/* 响应头规则");
  assert.match(rootBlock, /Cross-Origin-Opener-Policy:\s*same-origin/i);
  assert.match(rootBlock, /Cross-Origin-Embedder-Policy:\s*require-corp/i);
  assert.match(graphBlock, /!\s*Cross-Origin-Embedder-Policy/i);
  assert.match(graphBlock, /!\s*Cross-Origin-Opener-Policy/i);
  assert.match(redirects, /^\/caj\s+\/\s+308/m);
});

test("llms.txt 覆盖首页 CAJ 转换、外挂缓存与知识图谱关键选择器", async () => {
  const [guide, homeHtml] = await Promise.all([
    readFile(new URL("site/llms.txt", ROOT), "utf8"),
    readFile(new URL("site/index.html", ROOT), "utf8"),
  ]);
  for (const token of [
    "/graph/",
    "#fileInput",
    "#summary",
    "#zipBtn",
    "#resetBtn",
    "#fontCacheDownloadBtn",
    "#btnToggleSidebar",
    "__cajState",
    "100",
  ]) {
    assert.ok(guide.includes(token), `llms.txt 应说明 ${token}`);
  }
  assert.match(homeHtml, /rel="alternate"[^>]+href="\.\/llms\.txt"/);
});

test("404 页共用统一视觉样式且设置 noindex", async () => {
  const html = await readFile(new URL("site/404.html", ROOT), "utf8");
  assert.match(html, /href="\/shared\/tokens\.css"/);
  assert.match(html, /noindex/);
});

test("robots 与 sitemap 指向全站 canonical 域名", async () => {
  const [robots, sitemap, homeHtml] = await Promise.all([
    readFile(new URL("site/robots.txt", ROOT), "utf8"),
    readFile(new URL("site/sitemap.xml", ROOT), "utf8"),
    readFile(new URL("site/index.html", ROOT), "utf8"),
  ]);
  const canonical = homeHtml.match(/<link rel="canonical" href="(https:\/\/[^/"]+)\/"/)?.[1];
  assert.equal(canonical, SITE_ORIGIN);
  const escaped = canonical.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.match(robots, new RegExp(`Sitemap: ${escaped}/sitemap\\.xml`));
  for (const route of ["/", "/graph/"]) {
    assert.ok(sitemap.includes(`<loc>${canonical}${route}</loc>`), `sitemap 应包含 ${route}`);
  }
});
