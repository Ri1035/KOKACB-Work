// 触发浏览器下载的底层动作；单文件与归档共用。

/**
 * 通过临时链接触发下载。URL 延后回收，避免部分浏览器来不及取用。
 * @param {Blob} blob
 * @param {string} filename
 */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
