// 拖放、文件夹递归展开、剪贴板粘贴与文件选择绑定。
// 只负责把用户提供的文件列表交给上层，不涉及队列逻辑。

const IGNORED_NAMES = new Set(["thumbs.db", "desktop.ini"]);

function isHiddenSystemFile(name) {
  if (!name) return true;
  if (name.startsWith(".")) return true;
  return IGNORED_NAMES.has(name.toLowerCase());
}

/** 将 FileSystemEntry 递归展开为 File[]（兼容目录超过 100 项的分批读取） */
async function readEntryFiles(entry, out = []) {
  if (!entry) return out;
  if (entry.isFile) {
    if (isHiddenSystemFile(entry.name)) return out;
    const file = await new Promise((resolve) => entry.file(resolve, () => resolve(null)));
    if (file) out.push(file);
    return out;
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
      if (!batch.length) break;
      for (const child of batch) {
        await readEntryFiles(child, out);
      }
    }
  }
  return out;
}

async function extractDroppedFiles(dataTransfer) {
  const items = Array.from(dataTransfer?.items || []);
  const entries = items
    .map((item) => (typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null))
    .filter(Boolean);

  if (entries.some((entry) => entry.isDirectory)) {
    const files = [];
    for (const entry of entries) {
      await readEntryFiles(entry, files);
    }
    return files;
  }
  return Array.from(dataTransfer?.files || []).filter((f) => !isHiddenSystemFile(f.name));
}

export function bindDropzone({ drop, input, onFiles }) {
  drop.addEventListener("click", () => input.click());

  drop.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", () => {
    const files = Array.from(input.files || []);
    input.value = ""; // 允许重复选择同一批文件
    if (files.length) onFiles(files);
  });

  for (const type of ["dragenter", "dragover"]) {
    drop.addEventListener(type, (event) => {
      event.preventDefault();
      drop.classList.add("is-drag");
    });
  }

  for (const type of ["dragleave", "drop"]) {
    drop.addEventListener(type, (event) => {
      event.preventDefault();
      if (type === "dragleave" && drop.contains(event.relatedTarget)) return;
      drop.classList.remove("is-drag");
    });
  }

  drop.addEventListener("drop", async (event) => {
    const files = await extractDroppedFiles(event.dataTransfer);
    if (files.length) onFiles(files);
  });

  // 支持在非文本输入焦点下通过 Ctrl+V 粘贴文件直接入队
  window.addEventListener("paste", (event) => {
    const tag = (event.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    const files = Array.from(event.clipboardData?.files || []).filter(
      (f) => !isHiddenSystemFile(f.name),
    );
    if (files.length) {
      event.preventDefault();
      onFiles(files);
    }
  });

  // 阻止浏览器在页面其它位置直接打开被拖入的文件
  for (const type of ["dragover", "drop"]) {
    window.addEventListener(type, (event) => {
      if (!drop.contains(event.target)) event.preventDefault();
    });
  }
}
