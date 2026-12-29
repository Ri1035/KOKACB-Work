// 右侧外挂资源与本机 OPFS 缓存面板视图与交互控制（覆盖 C8/HN-B 字库与 PP-OCRv4 中文模型）。

import {
  FONT_PACK_META,
  clearFontCache,
  inspectFontCache,
  inspectRemoteExtensions,
  inspectStorageQuota,
  prefetchFontPack,
} from "../platform/font-cache.js";
import {
  OCR_MODEL_PACK,
  clearOcrModelCache,
  inspectOcrModelCache,
  inspectOcrRemote,
  prefetchOcrModels,
} from "../platform/ocr-cache.js";

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MiB";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

export function bindCachePanel({
  statusEl,
  pillEl,
  progressEl,
  progressBarEl,
  progressTextEl,
  downloadBtn,
  clearBtn,
  ocrStatusEl,
  ocrPillEl,
  ocrProgressEl,
  ocrProgressBarEl,
  ocrProgressTextEl,
  ocrDownloadBtn,
  ocrClearBtn,
  quotaEl,
  modelsListEl,
}) {
  if (!statusEl || !downloadBtn || !clearBtn) return;

  let fontController = null;
  let ocrController = null;

  let fontState = {
    supported: true,
    cached: false,
    remoteReady: false,
    busy: false,
    note: "",
  };

  let ocrState = {
    supported: true,
    cached: false,
    remoteReady: false,
    busy: false,
    note: "",
  };

  async function renderQuota() {
    if (!quotaEl) return;
    const est = await inspectStorageQuota();
    if (!est || !est.quota) {
      quotaEl.textContent = "本机存储：由浏览器本地管理";
      return;
    }
    quotaEl.textContent = `本机已用 ${formatSize(est.usage)} / 可用配额 ${formatSize(est.quota)}`;
  }

  function renderFont() {
    if (!fontState.supported) {
      pillEl.textContent = "不支持 OPFS";
      pillEl.className = "ext-pill ext-pill--muted";
      statusEl.textContent = "当前浏览器环境不支持 OPFS 持久化缓存，仅支持基础格式转换。";
      downloadBtn.disabled = true;
      clearBtn.disabled = true;
      return;
    }

    if (fontState.busy) {
      pillEl.textContent = "下载中";
      pillEl.className = "ext-pill ext-pill--work";
      downloadBtn.textContent = "取消下载";
      downloadBtn.disabled = false;
      clearBtn.disabled = true;
      return;
    }

    downloadBtn.textContent = fontState.cached ? "已缓存" : "预下载缓存";
    downloadBtn.disabled = fontState.cached || !fontState.remoteReady;
    clearBtn.disabled = !fontState.cached;

    if (fontState.cached) {
      pillEl.textContent = "本机已缓存";
      pillEl.className = "ext-pill ext-pill--ok";
      statusEl.textContent =
        fontState.note ||
        `已缓存 ${formatSize(FONT_PACK_META.size)} 至本机 OPFS，C8/HN-B 离线可用。`;
    } else if (fontState.remoteReady) {
      pillEl.textContent = "未缓存";
      pillEl.className = "ext-pill";
      statusEl.textContent =
        fontState.note ||
        `R2 通道就绪（${formatSize(FONT_PACK_META.size)}），转换 C8/HN-B 时按需拉取，也可先缓存。`;
    } else {
      pillEl.textContent = "按需待连";
      pillEl.className = "ext-pill ext-pill--muted";
      statusEl.textContent =
        fontState.note || "当前未探测到 R2 字库通道；常规 CAJ / KDH / PDF / HN-A 可直接本地转换。";
    }
  }

  function renderOcr() {
    if (!ocrStatusEl || !ocrPillEl || !ocrDownloadBtn || !ocrClearBtn) return;

    if (!ocrState.supported) {
      ocrPillEl.textContent = "仅内存运行";
      ocrPillEl.className = "ext-pill ext-pill--muted";
      ocrStatusEl.textContent = "不支持 OPFS 缓存；点击「文字提取」时将按需加载至内存识别。";
      ocrDownloadBtn.disabled = true;
      ocrClearBtn.disabled = true;
      return;
    }

    if (ocrState.busy) {
      ocrPillEl.textContent = "下载中";
      ocrPillEl.className = "ext-pill ext-pill--work";
      ocrDownloadBtn.textContent = "取消下载";
      ocrDownloadBtn.disabled = false;
      ocrClearBtn.disabled = true;
      return;
    }

    ocrDownloadBtn.textContent = ocrState.cached ? "已缓存" : "预下载缓存";
    ocrDownloadBtn.disabled = ocrState.cached || !ocrState.remoteReady;
    ocrClearBtn.disabled = !ocrState.cached;

    if (ocrState.cached) {
      ocrPillEl.textContent = "本机已缓存";
      ocrPillEl.className = "ext-pill ext-pill--ok";
      ocrStatusEl.textContent =
        ocrState.note ||
        `已缓存 ${formatSize(OCR_MODEL_PACK.totalSize)} 至本机 OPFS，扫描页本地识别离线可用。`;
    } else if (ocrState.remoteReady) {
      ocrPillEl.textContent = "未缓存";
      ocrPillEl.className = "ext-pill";
      ocrStatusEl.textContent =
        ocrState.note ||
        `R2 通道就绪（${formatSize(OCR_MODEL_PACK.totalSize)}），用于扫描 PDF / HN-A 浏览器本地文字提取。`;
    } else {
      ocrPillEl.textContent = "按需待连";
      ocrPillEl.className = "ext-pill ext-pill--muted";
      ocrStatusEl.textContent = ocrState.note || "当前未探测到 R2 OCR 模型通道。";
    }
  }

  function renderModels(vendor, models) {
    if (!modelsListEl) return;
    modelsListEl.innerHTML = "";

    const graphVendor = vendor.filter((item) => String(item.path || "").includes("/vendor/graph/"));
    const ocrVendor = vendor.filter((item) => String(item.path || "").includes("/vendor/ocr/"));
    const pdfVendor = vendor.filter((item) => String(item.path || "").includes("/vendor/pdf/"));

    if (graphVendor.length) {
      const total = graphVendor.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
      const li = document.createElement("li");
      li.className = "ext-model-row";
      const name = document.createElement("span");
      name.textContent = `图谱同源依赖包（${graphVendor.length} 项）`;
      name.title = name.textContent;
      const meta = document.createElement("small");
      meta.textContent = `R2 · ${formatSize(total)}`;
      li.append(name, meta);
      modelsListEl.appendChild(li);
    }

    if (ocrVendor.length) {
      const total = ocrVendor.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
      const li = document.createElement("li");
      li.className = "ext-model-row";
      const name = document.createElement("span");
      name.textContent = `OCR / PDF 运行时（${ocrVendor.length} 项）`;
      name.title = name.textContent;
      const meta = document.createElement("small");
      meta.textContent = `WASM · ${formatSize(total)}`;
      li.append(name, meta);
      modelsListEl.appendChild(li);
    }

    if (pdfVendor.length) {
      const total = pdfVendor.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
      const li = document.createElement("li");
      li.className = "ext-model-row";
      const name = document.createElement("span");
      name.textContent = "PDF 合并拆分引擎（pdf-lib）";
      name.title = name.textContent;
      const meta = document.createElement("small");
      meta.textContent = `R2 · ${formatSize(total)}`;
      li.append(name, meta);
      modelsListEl.appendChild(li);
    }

    if (!models.length) {
      const li = document.createElement("li");
      li.className = "ext-model-empty";
      li.textContent = "扩展模型槽位就绪（/r2/models/ 只读权重）";
      modelsListEl.appendChild(li);
      return;
    }

    for (const m of models) {
      const li = document.createElement("li");
      li.className = "ext-model-row";
      const name = document.createElement("span");
      const label = String(m.name || m.id || "外挂模型");
      name.textContent = label;
      name.title = label;
      const meta = document.createElement("small");
      meta.textContent = `${m.runtime || "ONNX"} · ${formatSize(Number(m.sizeBytes))}`;
      li.append(name, meta);
      modelsListEl.appendChild(li);
    }
  }

  async function refresh() {
    const [fontInfo, remoteInfo, ocrInfo, ocrRemoteReady] = await Promise.all([
      inspectFontCache(),
      inspectRemoteExtensions(),
      inspectOcrModelCache(),
      inspectOcrRemote(),
    ]);
    fontState = {
      ...fontState,
      supported: fontInfo.supported,
      cached: fontInfo.cached,
      remoteReady: remoteInfo.fontRemoteReady,
      note: "",
    };
    ocrState = {
      ...ocrState,
      supported: ocrInfo.supported,
      cached: ocrInfo.cached,
      remoteReady: ocrRemoteReady,
      note: "",
    };
    renderFont();
    renderOcr();
    renderModels(remoteInfo.vendor, remoteInfo.models);
    renderQuota();
  }

  downloadBtn.addEventListener("click", async () => {
    if (fontController) {
      fontController.abort();
      return;
    }
    fontController = new AbortController();
    fontState.busy = true;
    fontState.note = "";
    progressEl.hidden = false;
    progressBarEl.style.width = "0%";
    progressTextEl.textContent = "正在连接 R2 外挂通道…";
    renderFont();

    try {
      await prefetchFontPack({
        signal: fontController.signal,
        onProgress: (loaded, total, phase) => {
          const pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          progressBarEl.style.width = `${pct}%`;
          if (phase === "verifying") {
            progressTextEl.textContent = "正在校验 SHA-256 完整性…";
          } else {
            progressTextEl.textContent = `已下载 ${pct}%（${formatSize(loaded)} / ${formatSize(total)}）`;
          }
        },
      });
      fontState.cached = true;
      fontState.note = "已校验并写入本机 OPFS 缓存，转换内核可直接复用。";
    } catch (error) {
      if (error?.name === "AbortError") {
        fontState.note = "已取消下载，未写入不完整缓存。";
      } else {
        fontState.note = error?.message || "下载失败，请稍后重试。";
      }
    } finally {
      fontController = null;
      fontState.busy = false;
      progressEl.hidden = true;
      renderFont();
      renderQuota();
    }
  });

  clearBtn.addEventListener("click", async () => {
    if (fontState.busy) return;
    await clearFontCache();
    fontState.cached = false;
    fontState.note = "已清除本机字库缓存，释放约 58.6 MiB 空间。";
    renderFont();
    renderQuota();
  });

  if (ocrDownloadBtn && ocrClearBtn) {
    ocrDownloadBtn.addEventListener("click", async () => {
      if (ocrController) {
        ocrController.abort();
        return;
      }
      ocrController = new AbortController();
      ocrState.busy = true;
      ocrState.note = "";
      ocrProgressEl.hidden = false;
      ocrProgressBarEl.style.width = "0%";
      ocrProgressTextEl.textContent = "正在连接 R2 模型通道…";
      renderOcr();

      try {
        await prefetchOcrModels({
          signal: ocrController.signal,
          onProgress: (loaded, total, phase) => {
            const pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
            ocrProgressBarEl.style.width = `${pct}%`;
            if (phase === "verifying") {
              ocrProgressTextEl.textContent = "正在校验 PP-OCRv4 模型 SHA-256…";
            } else {
              ocrProgressTextEl.textContent = `已下载 ${pct}%（${formatSize(loaded)} / ${formatSize(total)}）`;
            }
          },
        });
        ocrState.cached = true;
        ocrState.note = "已校验并写入本机 OPFS，扫描页本地 OCR 可离线使用。";
      } catch (error) {
        if (error?.name === "AbortError") {
          ocrState.note = "已取消下载，未写入不完整模型。";
        } else {
          ocrState.note = error?.message || "模型下载失败，请稍后重试。";
        }
      } finally {
        ocrController = null;
        ocrState.busy = false;
        ocrProgressEl.hidden = true;
        renderOcr();
        renderQuota();
      }
    });

    ocrClearBtn.addEventListener("click", async () => {
      if (ocrState.busy) return;
      await clearOcrModelCache();
      ocrState.cached = false;
      ocrState.note = "已清除本机 OCR 模型缓存，释放约 14.9 MiB 空间。";
      renderOcr();
      renderQuota();
    });
  }

  refresh();
  return { refresh };
}
