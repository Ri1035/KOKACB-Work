// 装配层：把转换内核、批量队列、外挂缓存面板与全站主题连接起来。

import { registerPwa } from "../shared/pwa.js";
import { bindThemeToggle } from "../shared/theme.js";
import { CONCURRENCY, MAX_BATCH, VERSION } from "./config.js";
import { batchFileName, clampBatch, errorInfo, outputName, uniqueNames } from "./core/format.js";
import { STATUS, createQueue, summarize } from "./core/queue.js";
import { saveArchive } from "./platform/archive.js";
import { convertFile } from "./platform/engine.js";
import { bindCachePanel } from "./ui/cache-panel.js";
import { bindDropzone } from "./ui/dropzone.js";
import { createOcrDialog } from "./ui/ocr-dialog.js";
import { bindOptions } from "./ui/options.js";
import { createQueueView } from "./ui/queue-view.js";

bindThemeToggle(document.getElementById("btnTheme"));
registerPwa();

const drop = document.getElementById("drop");
const fileInput = document.getElementById("fileInput");
const queueRoot = document.getElementById("queue");
const list = document.getElementById("list");
const summary = document.getElementById("summary");
const notice = document.getElementById("notice");

const buttons = {
  retryFailed: document.getElementById("retryFailedBtn"),
  zip: document.getElementById("zipBtn"),
  cancelAll: document.getElementById("cancelAllBtn"),
  clearFinished: document.getElementById("clearFinishedBtn"),
  reset: document.getElementById("resetBtn"),
};

/** 转换选项面板（书签、损坏页、R2 按需字库、TTKN 响应值） */
const readOptions = bindOptions({
  bookmarks: document.getElementById("optBookmarks"),
  damaged: document.getElementById("optDamaged"),
  r2Fonts: document.getElementById("optR2Fonts"),
  ttkn: document.getElementById("optTtkn"),
  hint: document.getElementById("optTtknHint"),
});

/** 外挂资源与本机 OPFS 缓存面板 */
const cachePanel = bindCachePanel({
  statusEl: document.getElementById("fontCacheStatus"),
  pillEl: document.getElementById("fontCachePill"),
  progressEl: document.getElementById("fontCacheProgress"),
  progressBarEl: document.getElementById("fontCacheBar"),
  progressTextEl: document.getElementById("fontCacheProgressText"),
  downloadBtn: document.getElementById("fontCacheDownloadBtn"),
  clearBtn: document.getElementById("fontCacheClearBtn"),
  ocrStatusEl: document.getElementById("ocrCacheStatus"),
  ocrPillEl: document.getElementById("ocrCachePill"),
  ocrProgressEl: document.getElementById("ocrCacheProgress"),
  ocrProgressBarEl: document.getElementById("ocrCacheBar"),
  ocrProgressTextEl: document.getElementById("ocrCacheProgressText"),
  ocrDownloadBtn: document.getElementById("ocrCacheDownloadBtn"),
  ocrClearBtn: document.getElementById("ocrCacheClearBtn"),
  quotaEl: document.getElementById("storageQuota"),
  modelsListEl: document.getElementById("extModelsList"),
});

/** 本地 PDF 文字提取 / PP-OCRv4 扫描页识别弹窗 */
const ocrDialog = createOcrDialog({
  dialog: document.getElementById("ocrDialog"),
  titleEl: document.getElementById("ocrDialogTitle"),
  metaEl: document.getElementById("ocrDialogMeta"),
  closeBtn: document.getElementById("ocrCloseBtn"),
  rangeInput: document.getElementById("ocrPageRange"),
  modeSelect: document.getElementById("ocrMode"),
  startBtn: document.getElementById("ocrStartBtn"),
  cancelBtn: document.getElementById("ocrCancelBtn"),
  progressWrap: document.getElementById("ocrProgress"),
  progressBar: document.getElementById("ocrProgressBar"),
  progressText: document.getElementById("ocrProgressText"),
  errorEl: document.getElementById("ocrError"),
  outputEl: document.getElementById("ocrOutput"),
  formatButtons: Array.from(document.querySelectorAll("[data-ocr-fmt]")),
  copyBtn: document.getElementById("ocrCopyBtn"),
  downloadTxtBtn: document.getElementById("ocrDownloadTxtBtn"),
  downloadMdBtn: document.getElementById("ocrDownloadMdBtn"),
  onModelCached: () => cachePanel?.refresh(),
});

const queue = createQueue({
  convert: async (file, context) => {
    const result = await convertFile(file, { ...context, options: readOptions() });
    // 若本次转换触发了按需拉取 R2 字库，顺手刷新缓存面板状态
    if (result?.report?.format === "c8") cachePanel?.refresh();
    return result;
  },
  concurrency: CONCURRENCY,
  onChange: (items) => draw(items),
});

const view = createQueueView({
  root: queueRoot,
  list,
  summary,
  buttons,
  actions: {
    onOcr: (id) => {
      const target = queue.items.find((entry) => entry.id === id);
      if (target?.blob) ocrDialog.open(target);
    },
    onRetry: (id) => queue.retry(id),
    onCancel: (id) => queue.cancel(id),
  },
});

/** 打包状态：非空时锁定会释放暂存的按钮，并把进度写进按钮文案 */
let packing = null;

function draw(items = queue.items) {
  view.render(items, { locked: Boolean(packing), zipLabel: packing?.label });
}

/** 打包下载全部已完成结果 */
async function exportArchive() {
  const ready = queue.items.filter((item) => item.status === STATUS.done && item.blob);
  if (!ready.length) return;

  const names = uniqueNames(ready.map((item) => outputName(item.name)));
  const entries = ready.map((item, index) => ({ name: names[index], blob: item.blob }));

  clearNotice();
  packing = { label: "打包中…" };
  draw();

  let lastPercent = -1;
  try {
    await saveArchive(entries, batchFileName(), {
      onProgress: (written, total) => {
        if (!packing || !total) return;
        const percent = Math.round((written / total) * 100);
        if (percent === lastPercent) return;
        lastPercent = percent;
        packing.label = `打包中… ${percent}%`;
        draw();
      },
    });
  } catch (error) {
    const info = errorInfo(error);
    notice.textContent = `打包失败：${info.text}（${info.code}）`;
    notice.title = info.detail;
    notice.hidden = false;
  } finally {
    packing = null;
    draw();
  }
}

function showNotice(message, detail = "") {
  notice.textContent = message;
  notice.title = detail;
  notice.hidden = false;
}

function clearNotice() {
  notice.hidden = true;
  notice.textContent = "";
  notice.removeAttribute("title");
}

buttons.retryFailed.addEventListener("click", () => queue.retryFailed());
buttons.zip.addEventListener("click", () => exportArchive());
buttons.cancelAll.addEventListener("click", () => queue.cancelAll());
buttons.clearFinished.addEventListener("click", () => queue.clearFinished());
buttons.reset.addEventListener("click", () => {
  clearNotice();
  queue.reset();
});

bindDropzone({
  drop,
  input: fileInput,
  onFiles: (files) => {
    const { accepted, skipped } = clampBatch(queue.items.length, files.length, MAX_BATCH);
    if (skipped > 0) {
      showNotice(`一次最多处理 ${MAX_BATCH} 个文件，已忽略 ${skipped} 个`);
    } else {
      clearNotice();
    }
    queue.add(files.slice(0, accepted));
  },
});

for (const id of ["version", "navVersion"]) {
  const node = document.getElementById(id);
  if (node) node.textContent = VERSION;
}

/**
 * 自动化读取入口：给外部脚本一个稳定的就绪判据，
 * 不必解析中文文案，也不依赖逐行 DOM 轮询。
 */
window.__cajState = () => ({
  ...summarize(queue.items),
  packing: Boolean(packing),
  batchLimit: MAX_BATCH,
  version: VERSION,
});
