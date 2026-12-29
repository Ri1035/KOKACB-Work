// 本地 PDF 按页拆分与旋转导出弹窗。
// 复用纯逻辑 parsePageRange，全程纯浏览器本地无损重构 PDF，绝不上传文件。

import { parsePageRange } from "../core/ocr-format.js";
import { inspectPdfMeta } from "../platform/ocr-engine.js";
import { splitPdfBlob, triggerPdfDownload } from "../platform/pdf-tools.js";

export function createSplitDialog({
  dialog,
  titleEl,
  metaEl,
  closeBtn,
  rangeInput,
  rotateSelect,
  previewHintEl,
  errorEl,
  exportBtn,
}) {
  if (!dialog) return { open: () => {} };

  let currentFile = null;
  let totalPages = 0;
  let busy = false;

  function setError(message = "") {
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  function updatePreview() {
    if (totalPages < 1) {
      previewHintEl.textContent = "正在读取文档页数…";
      exportBtn.disabled = true;
      return;
    }
    const parsed = parsePageRange(rangeInput.value, totalPages);
    if (parsed.error) {
      setError(parsed.error);
      previewHintEl.textContent = `共 ${totalPages} 页`;
      exportBtn.disabled = true;
      return;
    }
    setError("");
    previewHintEl.textContent = `将无损抽取 ${parsed.pages.length} / ${totalPages} 页`;
    exportBtn.disabled = busy || parsed.pages.length === 0;
  }

  async function open(item) {
    if (!item?.blob) return;
    currentFile = { name: item.name, blob: item.blob };
    totalPages = Number.isFinite(item.info?.pageCount) ? item.info.pageCount : 0;
    busy = false;
    setError("");
    titleEl.textContent = item.name;
    metaEl.textContent = totalPages
      ? `共 ${totalPages} 页 · 浏览器本地无损拆分`
      : "正在读取文档页数…";
    rangeInput.value = totalPages > 1 ? `1-${Math.min(5, totalPages)}` : "1";
    rotateSelect.value = "0";
    exportBtn.textContent = "导出拆分 PDF";

    if (typeof dialog.showModal === "function" && !dialog.open) {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    if (totalPages < 1) {
      updatePreview();
      try {
        const meta = await inspectPdfMeta(item.blob);
        totalPages = meta.pageCount;
        metaEl.textContent = `共 ${totalPages} 页 · 浏览器本地无损拆分`;
        rangeInput.value = totalPages > 1 ? `1-${Math.min(5, totalPages)}` : "1";
      } catch (error) {
        setError(`读取 PDF 页数失败：${error?.message || error}`);
        metaEl.textContent = "无法解析页数";
      }
    }
    updatePreview();
  }

  rangeInput.addEventListener("input", updatePreview);

  exportBtn.addEventListener("click", async () => {
    if (!currentFile?.blob || busy) return;
    const parsed = parsePageRange(rangeInput.value, totalPages);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    busy = true;
    exportBtn.disabled = true;
    exportBtn.textContent = "拆分生成中…";
    setError("");
    try {
      const result = await splitPdfBlob(currentFile.blob, {
        originalName: currentFile.name,
        pages: parsed.pages,
        rotation: Number(rotateSelect.value) || 0,
      });
      triggerPdfDownload(result.blob, result.filename);
      metaEl.textContent = `已导出 ${result.filename}（${result.pageCount} 页）`;
      dialog.dataset.lastExport = result.filename;
    } catch (error) {
      setError(`拆分失败：${error?.message || error}`);
    } finally {
      busy = false;
      exportBtn.textContent = "导出拆分 PDF";
      updatePreview();
    }
  });

  closeBtn.addEventListener("click", () => {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && typeof dialog.close === "function") {
      dialog.close();
    }
  });

  return { open };
}
