// 本地文字提取 / OCR 的纯逻辑工具：页码范围解析、文本层稀疏判定、行序还原与结果格式化。
// 遵循分层边界：严禁依赖 window / document / navigator，可在 Node 中直接单测。

const EXTENSION_RE = /\.[^./\\]+$/;
const SEP_RE = /[,，、\s]+/;
const RANGE_RE = /^(\d+)\s*[-~～—–]\s*(\d+)$/;
const SINGLE_RE = /^\d+$/;

/**
 * 解析页码范围表达式（1 起始闭区间）。
 * - 留空表示全部页（1..totalPages）
 * - 支持逗号/顿号/空格分隔与区间，如 "1-3, 5, 8-10"
 * @param {string} rawExpr
 * @param {number} totalPages
 * @returns {{ pages: number[], error: string }}
 */
export function parsePageRange(rawExpr, totalPages) {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    return { pages: [], error: "文档页数无效" };
  }
  const trimmed = String(rawExpr ?? "").trim();
  if (!trimmed) {
    return {
      pages: Array.from({ length: totalPages }, (_, index) => index + 1),
      error: "",
    };
  }

  const tokens = trimmed.split(SEP_RE).filter(Boolean);
  if (!tokens.length) {
    return {
      pages: Array.from({ length: totalPages }, (_, index) => index + 1),
      error: "",
    };
  }

  const set = new Set();
  for (const token of tokens) {
    if (SINGLE_RE.test(token)) {
      const page = Number.parseInt(token, 10);
      if (page < 1 || page > totalPages) {
        return { pages: [], error: `页码 ${page} 超出范围（共 ${totalPages} 页）` };
      }
      set.add(page);
      continue;
    }

    const rangeMatch = RANGE_RE.exec(token);
    if (rangeMatch) {
      let start = Number.parseInt(rangeMatch[1], 10);
      let end = Number.parseInt(rangeMatch[2], 10);
      if (start > end) [start, end] = [end, start];
      if (start < 1 || end > totalPages) {
        return { pages: [], error: `页码区间 ${token} 超出范围（共 ${totalPages} 页）` };
      }
      for (let p = start; p <= end; p++) set.add(p);
      continue;
    }

    return { pages: [], error: `无法解析页码片段「${token}」，示例：1-5, 8` };
  }

  return {
    pages: Array.from(set).sort((a, b) => a - b),
    error: "",
  };
}

/**
 * 判断 PDF 单页原生文本层是否过少（扫描图像页或无文字层）。
 * @param {string} text
 * @param {number} [minChars=20]
 */
export function isTextLayerSparse(text, minChars = 20) {
  const compact = String(text ?? "").replace(/\s+/g, "");
  return compact.length < minChars;
}

/**
 * 生成导出文本或 Markdown 文件名。
 * @param {string} originalName
 * @param {"txt" | "md"} [ext="txt"]
 */
export function ocrOutputName(originalName, ext = "txt") {
  const safeExt = ext === "md" ? "md" : "txt";
  const base = String(originalName || "document").replace(EXTENSION_RE, "");
  return `${base || "document"}.${safeExt}`;
}

/**
 * 生成拆分后的 PDF 文件名。
 * @param {string} originalName
 * @param {number[]} pages
 */
export function splitPdfOutputName(originalName, pages) {
  const base = String(originalName || "document").replace(EXTENSION_RE, "") || "document";
  if (!Array.isArray(pages) || !pages.length) return `${base}_split.pdf`;
  if (pages.length === 1) return `${base}_p${pages[0]}.pdf`;
  const first = pages[0];
  const last = pages[pages.length - 1];
  const contiguous = last - first + 1 === pages.length;
  return contiguous ? `${base}_p${first}-${last}.pdf` : `${base}_${pages.length}页拆分.pdf`;
}

/**
 * 将逐行 OCR 检测框按几何坐标还原为“保留原始换行”文本：
 * - 同行（中心 Y 坐标差小于半行高）按 X 从左到右用空格拼接；
 * - 跨行严格保留换行符，适合目录、参考文献、表格与多行标题。
 * @param {Array<{ text: string, box?: number[][] }>} srcLines
 */
export function assembleOcrLines(srcLines) {
  if (!Array.isArray(srcLines) || srcLines.length === 0) return "";

  const normalized = [];
  for (const item of srcLines) {
    const text = String(item?.text || "").trim();
    if (!text) continue;
    const box = Array.isArray(item?.box) && item.box.length >= 4 ? item.box : null;
    if (!box) {
      normalized.push({ text, x: 0, y: normalized.length * 20, h: 16 });
      continue;
    }
    const ys = box.map((pt) => Number(pt?.[1]) || 0);
    const xs = box.map((pt) => Number(pt?.[0]) || 0);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const minX = Math.min(...xs);
    normalized.push({
      text,
      x: minX,
      y: (minY + maxY) / 2,
      h: Math.max(8, maxY - minY),
    });
  }

  if (!normalized.length) return "";
  normalized.sort((a, b) => a.y - b.y || a.x - b.x);

  const rows = [];
  for (const seg of normalized) {
    const prev = rows[rows.length - 1];
    if (prev && Math.abs(seg.y - prev.y) <= Math.max(prev.h, seg.h) * 0.55) {
      prev.items.push(seg);
      prev.y = (prev.y * (prev.items.length - 1) + seg.y) / prev.items.length;
      prev.h = Math.max(prev.h, seg.h);
    } else {
      rows.push({ y: seg.y, h: seg.h, items: [seg] });
    }
  }

  return rows
    .map((row) =>
      row.items
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(" "),
    )
    .join("\n")
    .trim();
}

/**
 * 将按页提取的结果整理为纯文本或 Markdown。
 * @param {Array<{ page: number, source: "text" | "ocr", text: string, rawLinesText?: string, confidence?: number }>} entries
 * @param {{ title?: string, format?: "txt" | "md", preserveLineBreaks?: boolean }} [options]
 */
export function formatOcrDocument(
  entries,
  { title = "", format = "txt", preserveLineBreaks = false } = {},
) {
  if (!Array.isArray(entries) || entries.length === 0) return "";

  const sorted = [...entries].sort((a, b) => a.page - b.page);
  const pickBody = (entry) => {
    if (preserveLineBreaks && entry.source === "ocr" && entry.rawLinesText) {
      return String(entry.rawLinesText).trim();
    }
    return String(entry.text || "").trim();
  };

  if (format === "md") {
    const ocrCount = sorted.filter((e) => e.source === "ocr").length;
    const textCount = sorted.length - ocrCount;
    const heading = title ? `# ${title.replace(EXTENSION_RE, "")}` : "# 文档文字提取";
    const meta = `> 共提取 ${sorted.length} 页（原生文本层 ${textCount} 页 · 本地 PP-OCRv4 识别 ${ocrCount} 页）`;
    const sections = sorted.map((entry) => {
      const tag =
        entry.source === "ocr"
          ? Number.isFinite(entry.confidence)
            ? `本地 OCR · 置信度 ${Math.round(entry.confidence * 100)}%`
            : "本地 OCR"
          : "原生文本层";
      const body = pickBody(entry) || "_（本页未识别到文字）_";
      return `## 第 ${entry.page} 页（${tag}）\n\n${body}`;
    });
    return `${heading}\n\n${meta}\n\n${sections.join("\n\n")}\n`;
  }

  if (sorted.length === 1) {
    return `${pickBody(sorted[0])}\n`;
  }

  const blocks = sorted.map((entry) => {
    const tag = entry.source === "ocr" ? "本地 OCR" : "原生文本";
    const body = pickBody(entry) || "（本页未识别到文字）";
    return `===== 第 ${entry.page} 页（${tag}） =====\n${body}`;
  });
  return `${blocks.join("\n\n")}\n`;
}
