// 拖放与文件选择绑定：只负责把用户选中的文件交出去，不涉及队列逻辑。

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

  drop.addEventListener("drop", (event) => {
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length) onFiles(files);
  });

  // 阻止浏览器在页面其它位置直接打开被拖入的文件
  for (const type of ["dragover", "drop"]) {
    window.addEventListener(type, (event) => {
      if (!drop.contains(event.target)) event.preventDefault();
    });
  }
}
