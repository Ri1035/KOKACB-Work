// 队列视图：把队列状态渲染到 DOM，并把用户操作转发回队列。
// 逐行复用已有节点，仅在字段真正变化时更新，避免进度回调引发无谓的重排。

import { errorInfo, formatLabel, humanBytes, outputName } from "../core/format.js";
import { STATUS, summarize } from "../core/queue.js";

const STATUS_TEXT = {
  [STATUS.queued]: "排队",
  [STATUS.running]: "转换中",
  [STATUS.done]: "完成",
  [STATUS.failed]: "失败",
  [STATUS.cancelled]: "已取消",
};

const $ = (selector, root = document) => root.querySelector(selector);

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function metaHtml(item) {
  const parts = [`<span>${humanBytes(item.size)}</span>`];
  if (item.info) {
    parts.push(`<span class="fmt">${formatLabel(item.info.format)}</span>`);
    if (Number.isFinite(item.info.pageCount)) parts.push(`<span>${item.info.pageCount} 页</span>`);
  }
  if (item.sink === "opfs") parts.push("<span>磁盘暂存</span>");

  if (item.report) {
    if (item.report.bookmarksWritten)
      parts.push(`<span>书签 ${item.report.bookmarksWritten}</span>`);
    if (item.report.outlineOmitted) parts.push(`<span class="err">未写入大纲</span>`);
    if (item.report.outlineWarnings)
      parts.push(`<span class="err">大纲缺陷 ${item.report.outlineWarnings}</span>`);
    if (item.report.substitutedGlyphs)
      parts.push(`<span class="err">字形近似 ${item.report.substitutedGlyphs}</span>`);
    const omitted = item.report.omittedPages;
    if (omitted?.length) {
      const pages = omitted.map((entry) => entry.pageIndex + 1).join("、");
      parts.push(
        `<span class="err" title="第 ${escapeAttr(pages)} 页无法恢复，已用空白页替代">替代空白页 ${omitted.length}</span>`,
      );
    }
  }
  if (item.blob) parts.push(`<span>输出 ${humanBytes(item.blob.size)}</span>`);
  if (item.error) {
    const { code, text, detail } = errorInfo(item.error);
    parts.push(`<span class="err" title="${escapeAttr(detail)}">${code} · ${text}</span>`);
  }
  return parts.join("");
}

function barMode(item) {
  if (item.status === STATUS.running) return item.fraction > 0 ? "progress" : "indet";
  if (item.status === STATUS.done) return "done";
  if (item.status === STATUS.failed || item.status === STATUS.cancelled) return "fail";
  return "idle";
}

const BAR_CLASS = {
  idle: "bar",
  progress: "bar",
  indet: "bar bar--indet",
  done: "bar bar--done",
  fail: "bar bar--fail",
};

/**
 * @param {object} options
 * @param {HTMLElement} options.root 需要显示/隐藏的队列容器
 * @param {HTMLElement} options.list 行容器
 * @param {HTMLElement} options.summary 汇总文本节点
 * @param {object} options.buttons 工具栏按钮引用
 * @param {object} options.actions 用户操作回调
 * @returns {{ render: (items: object[], options?: { locked?: boolean, zipLabel?: string }) => void }}
 */
export function createQueueView({ root, list, summary, buttons, actions }) {
  /** @type {Map<number, object>} */
  const rows = new Map();

  function ensureRow(item) {
    const existing = rows.get(item.id);
    if (existing) return existing;

    const el = document.createElement("li");
    el.className = "row";
    el.style.setProperty("--d", `${Math.min(rows.size, 8) * 45}ms`);
    el.innerHTML = `
      <span class="row__idx"></span>
      <div class="row__main">
        <div class="row__name"></div>
        <div class="row__meta"></div>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="转换进度"><i></i></div>
      </div>
      <div class="row__act">
        <span class="status"></span>
        <button class="btn" type="button" data-action="ocr" hidden>文字提取</button>
        <button class="btn" type="button" data-action="split" hidden>拆分</button>
        <a class="btn" data-action="preview" target="_blank" rel="noopener" hidden>预览</a>
        <a class="btn btn--primary" data-action="download" hidden>下载 PDF</a>
        <button class="btn" type="button" data-action="retry" hidden>重试</button>
        <button class="btn btn--ghost" type="button" data-action="cancel" hidden>取消</button>
      </div>`;

    const row = {
      el,
      idx: $(".row__idx", el),
      name: $(".row__name", el),
      meta: $(".row__meta", el),
      bar: $(".bar", el),
      fill: $("i", el),
      status: $(".status", el),
      ocr: $('[data-action="ocr"]', el),
      split: $('[data-action="split"]', el),
      preview: $('[data-action="preview"]', el),
      download: $('[data-action="download"]', el),
      retry: $('[data-action="retry"]', el),
      cancel: $('[data-action="cancel"]', el),
      url: null,
      pct: -1,
      mode: null,
      metaHtml: null,
    };

    row.name.textContent = item.name;
    row.name.title = item.name;
    row.ocr.addEventListener("click", () => actions.onOcr?.(item.id));
    row.split.addEventListener("click", () => actions.onSplit?.(item.id));
    row.preview.addEventListener("click", (event) => {
      if (!row.url) event.preventDefault();
    });
    row.download.addEventListener("click", (event) => {
      if (!row.url) event.preventDefault();
    });
    row.retry.addEventListener("click", () => actions.onRetry(item.id));
    row.cancel.addEventListener("click", () => actions.onCancel(item.id));

    list.append(el);
    rows.set(item.id, row);
    return row;
  }

  function render(items, options = {}) {
    const stats = summarize(items);
    const seen = new Set();

    items.forEach((item, index) => {
      const row = ensureRow(item);
      seen.add(item.id);

      const idxText = String(index + 1).padStart(2, "0");
      if (row.idx.textContent !== idxText) row.idx.textContent = idxText;

      // 供外部脚本按状态筛选；属性写入很轻，不必比较旧值
      row.el.dataset.status = item.status;
      row.el.dataset.name = item.name;

      const statusText =
        item.status === STATUS.running
          ? item.stage || STATUS_TEXT.running
          : STATUS_TEXT[item.status];
      if (row.status.textContent !== statusText) row.status.textContent = statusText;
      const statusClass =
        "status" +
        (item.status === STATUS.done
          ? " status--done"
          : item.status === STATUS.failed
            ? " status--fail"
            : item.status === STATUS.running
              ? " status--work"
              : "");
      if (row.status.className !== statusClass) row.status.className = statusClass;

      const mode = barMode(item);
      if (row.mode !== mode) {
        row.mode = mode;
        row.bar.className = BAR_CLASS[mode];
        // 只有「转换中」是持续进度；其余状态移除数值语义，避免读屏播报陈旧进度
        if (item.status === STATUS.running) {
          row.bar.setAttribute("aria-busy", "true");
          row.el.setAttribute("aria-busy", "true");
        } else {
          row.bar.removeAttribute("aria-valuenow");
          row.bar.removeAttribute("aria-valuetext");
          row.bar.removeAttribute("aria-busy");
          row.el.removeAttribute("aria-busy");
        }
      }
      if (mode === "progress") {
        const pct = Math.round(item.fraction * 100);
        if (row.pct !== pct) {
          row.pct = pct;
          row.fill.style.width = `${pct}%`;
          row.bar.setAttribute("aria-valuenow", String(pct));
          row.bar.setAttribute("aria-valuetext", `${item.stage || "转换中"} ${pct}%`);
        }
      } else if (row.pct !== -1) {
        row.pct = -1;
        row.fill.style.width = "";
      }

      const meta = metaHtml(item);
      if (row.metaHtml !== meta) {
        row.metaHtml = meta;
        row.meta.innerHTML = meta;
      }

      const ready = item.status === STATUS.done && item.blob;
      if (!ready && row.url) {
        URL.revokeObjectURL(row.url);
        row.url = null;
      }
      if (ready) {
        if (!row.url) row.url = URL.createObjectURL(item.blob);
        row.preview.href = row.url;
        row.download.href = row.url;
        row.download.download = outputName(item.name);
      }
      row.ocr.hidden = !ready;
      row.split.hidden = !ready;
      row.preview.hidden = !ready;
      row.download.hidden = !ready;
      row.retry.hidden = item.status !== STATUS.failed && item.status !== STATUS.cancelled;
      row.cancel.hidden = item.status !== STATUS.running;
    });

    for (const [id, row] of rows) {
      if (seen.has(id)) continue;
      if (row.url) URL.revokeObjectURL(row.url);
      row.el.remove();
      rows.delete(id);
    }

    root.hidden = items.length === 0;

    if (items.length) {
      const parts = [`共 ${stats.total} 个`, `完成 ${stats.done}`, `失败 ${stats.failed}`];
      if (stats.cancelled) parts.push(`取消 ${stats.cancelled}`);
      if (stats.running) parts.push(`处理中 ${stats.running}`);
      if (stats.queued) parts.push(`等待 ${stats.queued}`);
      parts.push(`输出合计 ${humanBytes(stats.outputBytes)}`);
      summary.textContent = parts.join(" · ");
    } else {
      summary.textContent = "";
    }

    const locked = options.locked === true;
    const canZip = stats.done > 0;
    // 机器可读的就绪判据，避免外部脚本解析中文文案
    summary.dataset.total = String(stats.total);
    summary.dataset.done = String(stats.done);
    summary.dataset.failed = String(stats.failed);
    summary.dataset.cancelled = String(stats.cancelled);
    summary.dataset.packing = locked ? "1" : "0";
    buttons.zip.disabled = locked || !canZip;
    // 打包期间文案由装配层控制，避免队列变化把「打包中 42%」冲掉
    buttons.zip.textContent =
      locked && options.zipLabel
        ? options.zipLabel
        : stats.done
          ? `打包下载 (${stats.done})`
          : "打包下载";
    if (buttons.mergePdf) {
      buttons.mergePdf.disabled = locked || stats.done < 2;
      buttons.mergePdf.textContent =
        locked && options.mergeLabel
          ? options.mergeLabel
          : stats.done >= 2
            ? `合并 PDF (${stats.done})`
            : "合并 PDF";
    }
    buttons.retryFailed.disabled = stats.failed + stats.cancelled === 0;
    buttons.cancelAll.disabled = stats.running + stats.queued === 0;
    // 打包期间禁止会释放输出暂存的操作，避免与归档读取竞态
    buttons.clearFinished.disabled = locked || stats.done + stats.failed + stats.cancelled === 0;
    buttons.reset.disabled = locked || stats.total === 0;
  }

  return { render };
}
