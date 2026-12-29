// 本地文字提取 / OCR 对话框视图与交互控制。
// 全程纯浏览器执行，支持按页码范围、智能/强制 OCR、实时流式展示以及 TXT / Markdown 复制与导出。

import { formatOcrDocument, ocrOutputName, parsePageRange } from "../core/ocr-format.js";
import { extractPdfText, inspectPdfMeta } from "../platform/ocr-engine.js";

function downloadText(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createOcrDialog({
  dialog,
  titleEl,
  metaEl,
  closeBtn,
  rangeInput,
  modeSelect,
  startBtn,
  cancelBtn,
  progressWrap,
  progressBar,
  progressText,
  errorEl,
  outputEl,
  formatButtons,
  layoutButtons = [],
  copyBtn,
  downloadTxtBtn,
  downloadMdBtn,
  onModelCached,
}) {
  if (!dialog) return { open: () => {} };

  let currentFile = null;
  let totalPages = 0;
  let results = [];
  let outputFormat = "txt";
  let layoutMode = "paragraph";
  let controller = null;

  function setError(message = "") {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  function setBusy(busy) {
    startBtn.disabled = busy || totalPages < 1;
    cancelBtn.hidden = !busy;
    rangeInput.disabled = busy;
    modeSelect.disabled = busy;
    progressWrap.hidden = !busy;
    dialog.dataset.busy = busy ? "1" : "0";
  }

  function renderOutput() {
    const text = formatOcrDocument(results, {
      title: currentFile?.name || "",
      format: outputFormat,
      preserveLineBreaks: layoutMode === "lines",
    });
    outputEl.value = text;
    const hasOutput = text.trim().length > 0;
    copyBtn.disabled = !hasOutput;
    downloadTxtBtn.disabled = !hasOutput;
    downloadMdBtn.disabled = !hasOutput;
    dialog.dataset.pagesDone = String(results.length);
  }

  function setFormat(next) {
    outputFormat = next === "md" ? "md" : "txt";
    for (const btn of formatButtons) {
      const active = btn.dataset.ocrFmt === outputFormat;
      btn.classList.toggle("is-on", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    renderOutput();
  }

  function setLayout(next) {
    layoutMode = next === "lines" ? "lines" : "paragraph";
    for (const btn of layoutButtons) {
      const active = btn.dataset.ocrLayout === layoutMode;
      btn.classList.toggle("is-on", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    renderOutput();
  }

  function abortCurrent() {
    if (controller) {
      controller.abort();
      controller = null;
    }
  }

  async function open(item) {
    if (!item?.blob) return;
    abortCurrent();

    currentFile = { name: item.name, blob: item.blob };
    totalPages = Number.isFinite(item.info?.pageCount) ? item.info.pageCount : 0;
    results = [];
    setError("");
    titleEl.textContent = item.name;
    metaEl.textContent = totalPages ? `共 ${totalPages} 页 · 浏览器本地推理` : "正在读取文档页数…";
    rangeInput.value = totalPages > 20 ? "1-10" : "";
    outputEl.value = "";
    progressBar.style.width = "0%";
    progressText.textContent = "";
    setFormat("txt");
    setLayout("paragraph");
    setBusy(false);

    if (typeof dialog.showModal === "function" && !dialog.open) {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    if (totalPages < 1) {
      startBtn.disabled = true;
      try {
        const meta = await inspectPdfMeta(item.blob);
        totalPages = meta.pageCount;
        metaEl.textContent = `共 ${totalPages} 页 · 浏览器本地推理`;
        if (totalPages > 20 && !rangeInput.value) rangeInput.value = "1-10";
        startBtn.disabled = false;
      } catch (error) {
        setError(`读取 PDF 页数失败：${error?.message || error}`);
        metaEl.textContent = "无法解析页数";
      }
    }
  }

  async function runExtraction() {
    if (!currentFile?.blob || controller) return;
    setError("");

    const parsed = parsePageRange(rangeInput.value, totalPages);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }

    controller = new AbortController();
    results = [];
    renderOutput();
    setBusy(true);
    progressBar.style.width = "3%";
    progressText.textContent = "准备本地文字提取…";

    try {
      const mode = modeSelect.value === "ocr" ? "ocr" : "auto";
      await extractPdfText(currentFile.blob, {
        pages: parsed.pages,
        mode,
        signal: controller.signal,
        onModelCached,
        onProgress: (label, fraction) => {
          const pct = Math.max(2, Math.min(100, Math.round((fraction || 0) * 100)));
          progressBar.style.width = `${pct}%`;
          progressText.textContent = label;
        },
        onPageDone: (_entry, all) => {
          results = [...all];
          renderOutput();
        },
      });
      const ocrCount = results.filter((r) => r.source === "ocr").length;
      const textCount = results.length - ocrCount;
      metaEl.textContent = `共 ${totalPages} 页 · 已提取 ${results.length} 页（原生 ${textCount} · OCR ${ocrCount}）`;
    } catch (error) {
      if (error?.name === "AbortError") {
        setError("已取消提取，当前已识别的页面内容已保留。");
      } else {
        setError(`文字提取失败：${error?.message || error}`);
      }
    } finally {
      controller = null;
      setBusy(false);
    }
  }

  startBtn.addEventListener("click", () => runExtraction());
  cancelBtn.addEventListener("click", () => abortCurrent());
  closeBtn.addEventListener("click", () => {
    abortCurrent();
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  });
  dialog.addEventListener("cancel", () => abortCurrent());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      abortCurrent();
      if (typeof dialog.close === "function") dialog.close();
    }
  });

  for (const btn of formatButtons) {
    btn.addEventListener("click", () => setFormat(btn.dataset.ocrFmt));
  }

  for (const btn of layoutButtons) {
    btn.addEventListener("click", () => setLayout(btn.dataset.ocrLayout));
  }

  copyBtn.addEventListener("click", async () => {
    if (!outputEl.value) return;
    try {
      await navigator.clipboard.writeText(outputEl.value);
      const old = copyBtn.textContent;
      copyBtn.textContent = "已复制";
      setTimeout(() => {
        copyBtn.textContent = old;
      }, 1400);
    } catch {
      outputEl.select();
      document.execCommand("copy");
    }
  });

  downloadTxtBtn.addEventListener("click", () => {
    const content = formatOcrDocument(results, {
      title: currentFile?.name || "",
      format: "txt",
      preserveLineBreaks: layoutMode === "lines",
    });
    downloadText(content, ocrOutputName(currentFile?.name, "txt"), "text/plain; charset=utf-8");
  });

  downloadMdBtn.addEventListener("click", () => {
    const content = formatOcrDocument(results, {
      title: currentFile?.name || "",
      format: "md",
      preserveLineBreaks: layoutMode === "lines",
    });
    downloadText(content, ocrOutputName(currentFile?.name, "md"), "text/markdown; charset=utf-8");
  });

  return { open };
}
