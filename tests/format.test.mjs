import assert from "node:assert/strict";
// 纯函数测试：字节格式化、输出命名、同名去重与错误归一化。
import test from "node:test";
import {
  batchFileName,
  clampBatch,
  errorInfo,
  formatLabel,
  humanBytes,
  outputName,
  uniqueNames,
} from "../site/caj/src/core/format.js";

test("字节格式化按量级进位", () => {
  assert.equal(humanBytes(0), "0 B");
  assert.equal(humanBytes(547), "547 B");
  assert.equal(humanBytes(1024), "1.0 KB");
  assert.equal(humanBytes(1536), "1.5 KB");
  assert.equal(humanBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(humanBytes(120 * 1024 * 1024), "120 MB");
});

test("输出文件名替换扩展名且保留其它点号", () => {
  assert.equal(outputName("论文.caj"), "论文.pdf");
  assert.equal(outputName("report.final.v2.caj"), "report.final.v2.pdf");
  assert.equal(outputName("noext"), "noext.pdf");
});

test("批量上限：只接受剩余配额并统计被忽略的数量", () => {
  assert.deepEqual(clampBatch(0, 150, 100), { accepted: 100, skipped: 50 });
  assert.deepEqual(clampBatch(95, 10, 100), { accepted: 5, skipped: 5 });
  assert.deepEqual(clampBatch(100, 3, 100), { accepted: 0, skipped: 3 });
  assert.deepEqual(clampBatch(0, 0, 100), { accepted: 0, skipped: 0 });
});

test("与既有带序号的名字冲突时继续递增，不产生重复", () => {
  // 实际会踩到的场景：源文件本身就叫 `a (2).pdf`
  assert.deepEqual(uniqueNames(["a.pdf", "a.pdf", "a (2).pdf", "a.pdf"]), [
    "a.pdf",
    "a (2).pdf",
    "a (2) (2).pdf",
    "a (3).pdf",
  ]);
});

test("批量 500 个同名文件时结果全局唯一且连续", () => {
  const result = uniqueNames(Array.from({ length: 500 }, () => "论文.pdf"));
  assert.equal(new Set(result).size, 500);
  assert.equal(result[0], "论文.pdf");
  assert.equal(result[1], "论文 (2).pdf");
  assert.equal(result[499], "论文 (500).pdf");
});

test("格式标签未知时回退为大写原文", () => {
  assert.equal(formatLabel("caj"), "CAJ");
  assert.equal(formatLabel("c8"), "C8 / HN-B");
  assert.equal(formatLabel(null), "未知");
  assert.equal(formatLabel("xyz"), "XYZ");
});

test("错误信息按错误码给出中文说明并保留原始细节", () => {
  const error = new Error("input is not recognized");
  error.code = "UNSUPPORTED_FORMAT";
  const info = errorInfo(error);
  assert.equal(info.code, "UNSUPPORTED_FORMAT");
  assert.match(info.text, /不是受支持的文档格式/);
  assert.equal(info.detail, "input is not recognized");

  const unknown = errorInfo(new Error("boom"));
  assert.equal(unknown.code, "UNKNOWN");
  assert.equal(unknown.text, "转换失败");
});

test("压缩包文件名带日期与时间戳", () => {
  assert.equal(batchFileName(new Date(2026, 9, 17, 9, 35)), "caj2pdf-batch-20261017-0935.zip");
});
