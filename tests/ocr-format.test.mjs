import assert from "node:assert/strict";
import test from "node:test";

import {
  assembleOcrLines,
  formatOcrDocument,
  isTextLayerSparse,
  ocrOutputName,
  parsePageRange,
  splitPdfOutputName,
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

test("assembleOcrLines 按几何坐标保留原始换行与同行顺序", () => {
  const text = assembleOcrLines([
    {
      text: "右侧列",
      box: [
        [260, 10],
        [360, 10],
        [360, 34],
        [260, 34],
      ],
    },
    {
      text: "第二行正文",
      box: [
        [20, 60],
        [180, 60],
        [180, 84],
        [20, 84],
      ],
    },
    {
      text: "左侧列",
      box: [
        [20, 12],
        [120, 12],
        [120, 36],
        [20, 36],
      ],
    },
  ]);
  assert.equal(text, "左侧列 右侧列\n第二行正文");
});

test("formatOcrDocument 支持在智能分段与保留原始换行间即时切换", () => {
  const entries = [
    {
      page: 1,
      source: "ocr",
      text: "标题正文合并在一起",
      rawLinesText: "标题\n正文单独成行",
    },
  ];
  assert.equal(formatOcrDocument(entries, { preserveLineBreaks: false }), "标题正文合并在一起\n");
  assert.equal(formatOcrDocument(entries, { preserveLineBreaks: true }), "标题\n正文单独成行\n");
});

test("splitPdfOutputName 按页码范围生成可读文件名", () => {
  assert.equal(splitPdfOutputName("论文.caj", [3]), "论文_p3.pdf");
  assert.equal(splitPdfOutputName("论文.caj", [2, 3, 4]), "论文_p2-4.pdf");
  assert.equal(splitPdfOutputName("论文.caj", [1, 3, 7]), "论文_3页拆分.pdf");
});
