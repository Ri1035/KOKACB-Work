// 右侧外挂资源与本机 OPFS 缓存面板视图与交互控制。

import {
  FONT_PACK_META,
  clearFontCache,
  inspectFontCache,
  inspectRemoteExtensions,
  inspectStorageQuota,
  prefetchFontPack,
} from "../platform/font-cache.js";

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
  quotaEl,
  modelsListEl,
}) {
  if (!statusEl || !downloadBtn || !clearBtn) return;

  let controller = null;
  let state = {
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

  function render() {
    if (!state.supported) {
      pillEl.textContent = "不支持 OPFS";
      pillEl.className = "ext-pill ext-pill--muted";
      statusEl.textContent = "当前浏览器环境不支持 OPFS 持久化缓存，仅支持基础格式转换。";
      downloadBtn.disabled = true;
      clearBtn.disabled = true;
      return;
    }

    if (state.busy) {
      pillEl.textContent = "下载中";
      pillEl.className = "ext-pill ext-pill--work";
      downloadBtn.textContent = "取消下载";
      downloadBtn.disabled = false;
      clearBtn.disabled = true;
      return;
    }

    downloadBtn.textContent = state.cached ? "已缓存" : "预下载缓存";
    downloadBtn.disabled = state.cached || !state.remoteReady;
    clearBtn.disabled = !state.cached;

    if (state.cached) {
      pillEl.textContent = "本机已缓存";
      pillEl.className = "ext-pill ext-pill--ok";
      statusEl.textContent =
        state.note || `已缓存 ${formatSize(FONT_PACK_META.size)} 至本机 OPFS，C8/HN-B 离线可用。`;
    } else if (state.remoteReady) {
      pillEl.textContent = "未缓存";
      pillEl.className = "ext-pill";
      statusEl.textContent =
        state.note ||
        `R2 通道就绪（${formatSize(FONT_PACK_META.size)}），转换 C8/HN-B 时按需拉取，也可先缓存。`;
    } else {
      pillEl.textContent = "按需待连";
      pillEl.className = "ext-pill ext-pill--muted";
      statusEl.textContent =
        state.note || "当前未探测到 R2 字库通道；常规 CAJ / KDH / PDF / HN-A 可直接本地转换。";
    }
  }

  function renderModels(vendor, models) {
    if (!modelsListEl) return;
    modelsListEl.innerHTML = "";

    if (vendor.length) {
      const totalVendor = vendor.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
      const li = document.createElement("li");
      li.className = "ext-model-row";
      const name = document.createElement("span");
      name.textContent = `图谱同源依赖包（${vendor.length} 项）`;
      const meta = document.createElement("small");
      meta.textContent = `R2 · ${formatSize(totalVendor)}`;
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
      name.textContent = String(m.name || m.id || "外挂模型");
      const meta = document.createElement("small");
      meta.textContent = `${m.runtime || "ONNX"} · ${formatSize(Number(m.sizeBytes))}`;
      li.append(name, meta);
      modelsListEl.appendChild(li);
    }
  }

  async function refresh() {
    const [cacheInfo, remoteInfo] = await Promise.all([
      inspectFontCache(),
      inspectRemoteExtensions(),
    ]);
    state = {
      ...state,
      supported: cacheInfo.supported,
      cached: cacheInfo.cached,
      remoteReady: remoteInfo.fontRemoteReady,
      note: "",
    };
    render();
    renderModels(remoteInfo.vendor, remoteInfo.models);
    renderQuota();
  }

  downloadBtn.addEventListener("click", async () => {
    if (controller) {
      controller.abort();
      return;
    }
    controller = new AbortController();
    state.busy = true;
    state.note = "";
    progressEl.hidden = false;
    progressBarEl.style.width = "0%";
    progressTextEl.textContent = "正在连接 R2 外挂通道…";
    render();

    try {
      await prefetchFontPack({
        signal: controller.signal,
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
      state.cached = true;
      state.note = "已校验并写入本机 OPFS 缓存，转换内核可直接复用。";
    } catch (error) {
      if (error?.name === "AbortError") {
        state.note = "已取消下载，未写入不完整缓存。";
      } else {
        state.note = error?.message || "下载失败，请稍后重试。";
      }
    } finally {
      controller = null;
      state.busy = false;
      progressEl.hidden = true;
      render();
      renderQuota();
    }
  });

  clearBtn.addEventListener("click", async () => {
    if (state.busy) return;
    await clearFontCache();
    state.cached = false;
    state.note = "已清除本机字库缓存，释放约 58.6 MiB 空间。";
    render();
    renderQuota();
  });

  refresh();
  return { refresh };
}
