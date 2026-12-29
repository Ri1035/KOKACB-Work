// 全站主题同步：两个工具统一默认明亮主题，不跟随系统设备深浅色切换；
// 仅在用户手动切换时变更，并通过 localStorage（vibe_theme）跨页保持一致。

const THEME_KEY = "vibe_theme";
const DEFAULT_THEME = "light";
const VALID_THEMES = new Set(["dark", "light", "ocean", "forest"]);

const MOON_PATH =
  "M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.39 5.39 0 0 1-4.4 2.26 5.4 5.4 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z";
const SUN_PATHS =
  '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>';

export function readTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved && VALID_THEMES.has(saved)) return saved;
  } catch {
    // 禁用存储时回退默认明亮主题
  }
  return DEFAULT_THEME;
}

export function applyTheme(theme = readTheme(), persist = false) {
  const next = VALID_THEMES.has(theme) ? theme : DEFAULT_THEME;
  if (next === "dark") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", next);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", next === "dark" ? "#0A0B0D" : "#F6F7F9");
  }
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // 忽略存储写入异常
    }
  }
  return next;
}

export function bindThemeToggle(button) {
  if (!button) return;
  const renderIcon = (theme) => {
    const isDark = theme === "dark";
    button.setAttribute("aria-label", isDark ? "切换到明亮主题" : "切换到深色主题");
    button.title = isDark ? "切换到明亮主题" : "切换到深色主题";
    button.innerHTML = isDark
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SUN_PATHS}</svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${MOON_PATH}"/></svg>`;
  };

  let current = applyTheme(readTheme(), false);
  renderIcon(current);

  button.addEventListener("click", () => {
    current = applyTheme(current === "dark" ? "light" : "dark", true);
    renderIcon(current);
  });

  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) {
      current = applyTheme(readTheme(), false);
      renderIcon(current);
    }
  });
}
