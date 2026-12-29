// KOKACB-Work 门户装配层：主题同步、版本号展示、本地图谱摘要与 R2 资源清单检测。

import { bindThemeToggle } from "./shared/theme.js";
import { R2_FONT_PACK_URL, R2_MANIFEST_URL, VERSION } from "./shared/version.js";

const GRAPH_LS_KEY = "vibe_graph_graphs_v1";

bindThemeToggle(document.getElementById("btnTheme"));

for (const id of ["version", "heroVersion"]) {
  const el = document.getElementById(id);
  if (el) el.textContent = VERSION;
}

function formatMiB(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function renderLocalGraphSummary() {
  const el = document.getElementById("graphLocalStatus");
  if (!el) return;
  try {
    const raw = localStorage.getItem(GRAPH_LS_KEY);
    if (!raw) {
      el.innerHTML =
        '<i class="status-dot" aria-hidden="true"></i><span>内置产业链与技术栈模板，打开即可创建本地图谱</span>';
      return;
    }
    const data = JSON.parse(raw);
    const list = Array.isArray(data?.graphs) ? data.graphs : [];
    const current = list.find((g) => g.id === data.currentId) || list[0];
    if (!list.length) {
      el.innerHTML =
        '<i class="status-dot" aria-hidden="true"></i><span>本地图谱空间就绪，点击进入新建</span>';
      return;
    }
    const name = current?.name ? String(current.name) : "未命名图谱";
    const span = document.createElement("span");
    span.textContent = `本机已保存 ${list.length} 个图谱 · 当前：${name}`;
    el.innerHTML = '<i class="status-dot" aria-hidden="true"></i>';
    el.appendChild(span);
  } catch {
    el.innerHTML =
      '<i class="status-dot" aria-hidden="true"></i><span>浏览器本地存储就绪，支持 JSON / CSV / Excel 导入导出</span>';
  }
}

function createR2Card({ title, badge, slot = false, desc, meta }) {
  const card = document.createElement("article");
  card.className = "r2-item";

  const head = document.createElement("div");
  head.className = "r2-item__head";

  const titleEl = document.createElement("span");
  titleEl.className = "r2-item__title";
  titleEl.textContent = title;

  const pill = document.createElement("span");
  pill.className = slot ? "r2-pill r2-pill--slot" : "r2-pill";
  pill.textContent = badge;

  head.append(titleEl, pill);

  const descEl = document.createElement("p");
  descEl.className = "r2-item__desc";
  descEl.textContent = desc;

  const metaEl = document.createElement("div");
  metaEl.className = "r2-item__meta";
  metaEl.textContent = meta;

  card.append(head, descEl, metaEl);
  return card;
}

async function inspectR2Channel() {
  const cajStatus = document.getElementById("cajR2Status");
  const r2List = document.getElementById("r2List");
  if (!cajStatus || !r2List) return;

  let manifest = null;
  try {
    const res = await fetch(R2_MANIFEST_URL, { cache: "no-cache" });
    if (res.ok) manifest = await res.json();
  } catch {
    manifest = null;
  }

  let fontReady = false;
  let fontBytes = 61493200;
  try {
    const head = await fetch(R2_FONT_PACK_URL, { method: "HEAD", cache: "no-cache" });
    if (head.ok) {
      fontReady = true;
      const len = Number(head.headers.get("content-length"));
      if (Number.isFinite(len) && len > 0) fontBytes = len;
    }
  } catch {
    fontReady = false;
  }

  cajStatus.innerHTML = "";
  const dot = document.createElement("i");
  dot.className = fontReady ? "status-dot" : "status-dot status-dot--warn";
  dot.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.textContent = fontReady
    ? `R2 字库通道已连通（${formatMiB(fontBytes)}）· C8 / HN-B 原生文本页按需解锁`
    : "基础 CAJ / KDH / PDF / HN-A 离线可用 · R2 字库通道待同步";
  cajStatus.append(dot, text);

  r2List.innerHTML = "";
  r2List.appendChild(
    createR2Card({
      title: "CAJ / C8 原生文本字库包",
      badge: fontReady ? "R2 已就绪" : "按需挂载",
      slot: !fontReady,
      desc: "caj2pdf-rust 官方字库包，首次转换 C8 / HN-B 原生文本页时自动拉取、校验 SHA-256 并写入浏览器 OPFS。",
      meta: `${R2_FONT_PACK_URL} · ${formatMiB(fontBytes)}`,
    }),
  );

  const models = Array.isArray(manifest?.models) ? manifest.models : [];
  if (models.length) {
    for (const model of models) {
      r2List.appendChild(
        createR2Card({
          title: String(model.name || model.id || "外挂模型"),
          badge: String(model.runtime || "R2 模型"),
          desc: String(
            model.description || "通过同源 /r2/models/ 代理分发，支持 Range 分片与本地缓存。",
          ),
          meta: `${model.path || "/r2/models/"} · ${formatMiB(Number(model.sizeBytes))}`,
        }),
      );
    }
  } else {
    r2List.appendChild(
      createR2Card({
        title: "浏览器推理模型挂载口（预留）",
        badge: "插槽就绪",
        slot: true,
        desc: "已打通同源 /r2/models/* 只读流式代理（支持 Range 分片、ETag 与 COEP 隔离），上传 ONNX / WebLLM 权重并更新清单即可即插即用。",
        meta: "/r2/models/manifest.json · 前缀隔离 kokacb-work/",
      }),
    );
  }
}

renderLocalGraphSummary();
inspectR2Channel();
