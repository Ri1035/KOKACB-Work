import assert from "node:assert/strict";
import test from "node:test";

import {
  formatOcrDocument,
  isTextLayerSparse,
  ocrOutputName,
  parsePageRange,
} from "../site/src/core/ocr-format.js";

test("parsePageRange 留空时返回全部页码", () => {
  assert.deepEqual(parsePageRange("", 4), { pages: [1, 2, 3, 4], error: "" });
  assert.deepEqual(parsePageRange("   ", 2), { pages: [1, 2], error: "" });
});

test("parsePageRange 支持区间、中文分隔符、反转区间与自动去重排序", () => {
  assert.deepEqual(parsePageRange("5-3, 1、3，7~8", 10), {
    pages: [1, 3, 4, 5, 7, 8],
    error: "",
  });
});

test("parsePageRange 对越界或非法格式返回清晰中文报错", () => {
  const out = parsePageRange("1-12", 5);
  assert.deepEqual(out.pages, []);
  assert.match(out.error, /超出范围/);

  const bad = parsePageRange("1, abc", 5);
  assert.deepEqual(bad.pages, []);
  assert.match(bad.error, /无法解析/);

  const invalidTotal = parsePageRange("1", 0);
  assert.deepEqual(invalidTotal.pages, []);
  assert.match(invalidTotal.error, /无效/);
});

test("isTextLayerSparse 能准确区分扫描空白页与原生文本页", () => {
  assert.equal(isTextLayerSparse(""), true);
  assert.equal(isTextLayerSparse("   第 1 页  \n  "), true);
  assert.equal(
    isTextLayerSparse("这是一段足够长的原生学术论文正文内容，用于测试文本层判定是否正常工作。"),
    false,
  );
});

test("ocrOutputName 保留原有主体名并替换扩展名", () => {
  assert.equal(ocrOutputName("量子计算.2026.caj", "txt"), "量子计算.2026.txt");
  assert.equal(ocrOutputName("扫描件.pdf", "md"), "扫描件.md");
  assert.equal(ocrOutputName("无后缀文档", "txt"), "无后缀文档.txt");
});

test("formatOcrDocument 输出规范的纯文本与 Markdown", () => {
  const entries = [
    { page: 2, source: "ocr", text: "第二页扫描识别内容", confidence: 0.942 },
    { page: 1, source: "text", text: "第一页原生文本内容" },
  ];

  const txt = formatOcrDocument(entries, { title: "样本.caj", format: "txt" });
  assert.match(txt, /===== 第 1 页（原生文本） =====\n第一页原生文本内容/);
  assert.match(txt, /===== 第 2 页（本地 OCR） =====\n第二页扫描识别内容/);

  const md = formatOcrDocument(entries, { title: "样本.caj", format: "md" });
  assert.match(md, /^# 样本\n/);
  assert.match(md, /原生文本层 1 页 · 本地 PP-OCRv4 识别 1 页/);
  assert.match(md, /## 第 2 页（本地 OCR · 置信度 94%）/);
});

test("formatOcrDocument 单页纯文本不加多余分隔头", () => {
  const single = formatOcrDocument([{ page: 1, source: "ocr", text: "纯本地识别正文" }], {
    format: "txt",
  });
  assert.equal(single, "纯本地识别正文\n");
});
