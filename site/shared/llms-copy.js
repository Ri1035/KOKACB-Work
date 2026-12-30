// 顶栏「复制 AI 提示词」一键自动复制逻辑：读取同源 /llms.txt 并写入剪贴板。

const COPY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

let cachedPrompt = null;

async function fetchLlmsPrompt(url = "/llms.txt") {
  if (cachedPrompt) return cachedPrompt;
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  cachedPrompt = (await res.text()).trim();
  return cachedPrompt;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

/**
 * 绑定一键复制 AI 提示词按钮。
 * @param {HTMLButtonElement | null} button
 * @param {{ url?: string, onCopied?: (text: string) => void }} [options]
 */
export function bindLlmsCopy(button, { url = "/llms.txt", onCopied } = {}) {
  if (!button) return;
  const labelEl = button.querySelector("[data-llms-label]");
  const hintEl = button.querySelector("[data-llms-hint]");
  const iconEl = button.querySelector("[data-llms-icon]");
  const defaultLabel = labelEl?.textContent || "AI 提示词";
  const defaultHint = hintEl?.textContent || "点击复制";
  let timer = null;

  button.addEventListener("click", async () => {
    try {
      const prompt = await fetchLlmsPrompt(url);
      await copyText(prompt);
      button.classList.add("is-copied");
      button.dataset.copied = "1";
      if (iconEl) iconEl.innerHTML = CHECK_ICON;
      if (labelEl) labelEl.textContent = "已复制提示词";
      if (hintEl) hintEl.textContent = "发给 AI 即可";
      onCopied?.(prompt);

      clearTimeout(timer);
      timer = setTimeout(() => {
        button.classList.remove("is-copied");
        delete button.dataset.copied;
        if (iconEl) iconEl.innerHTML = COPY_ICON;
        if (labelEl) labelEl.textContent = defaultLabel;
        if (hintEl) hintEl.textContent = defaultHint;
      }, 2200);
    } catch {
      window.open(url, "_blank", "noopener");
    }
  });
}
