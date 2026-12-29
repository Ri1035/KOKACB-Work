// 转换选项面板：读取用户选择，并向用户反馈取值是否合法。

import { TTKN_PATTERN } from "../config.js";

/**
 * @param {{ bookmarks: HTMLInputElement, damaged: HTMLInputElement, r2Fonts?: HTMLInputElement | null, ttkn: HTMLInputElement, hint: HTMLElement }} fields
 * @returns {() => { includeBookmarks: boolean, allowDamaged: boolean, useR2Fonts: boolean, ttknResponse?: string }}
 */
export function bindOptions({ bookmarks, damaged, r2Fonts, ttkn, hint }) {
  function refreshHint() {
    const raw = ttkn.value.trim();
    if (!raw) {
      hint.textContent = "";
      ttkn.removeAttribute("aria-invalid");
      return;
    }
    const valid = TTKN_PATTERN.test(raw);
    hint.textContent = valid
      ? "格式正确，将作为解密响应值使用"
      : "需为 32 位十六进制字符（0-9 / a-f）";
    if (valid) ttkn.removeAttribute("aria-invalid");
    else ttkn.setAttribute("aria-invalid", "true");
  }

  ttkn.addEventListener("input", refreshHint);
  ttkn.addEventListener("blur", () => {
    ttkn.value = ttkn.value.trim();
    refreshHint();
  });
  refreshHint();

  return () => {
    const raw = ttkn.value.trim();
    return {
      includeBookmarks: bookmarks.checked,
      allowDamaged: damaged.checked,
      useR2Fonts: r2Fonts ? r2Fonts.checked : true,
      ttknResponse: TTKN_PATTERN.test(raw) ? raw : undefined,
    };
  };
}
