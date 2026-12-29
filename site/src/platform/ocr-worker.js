// 独立后台 Web Worker：在非主线程中运行 ONNX-WASM + PP-OCRv4 中文识别。
// 避免多页扫描识别阻塞页面滚动、进度刷新与取消交互；支持主线程随时 terminate 瞬时中止。

let ocrInstance = null;

function summarizeResult(result) {
  const paragraphs =
    Array.isArray(result?.parragraphs) && result.parragraphs.length
      ? result.parragraphs
      : Array.isArray(result?.src)
        ? result.src
        : [];

  const paragraphTexts = [];
  let sumConf = 0;
  let confCount = 0;

  for (const item of paragraphs) {
    const t = String(item?.text || "").trim();
    if (t) paragraphTexts.push(t);
    if (Number.isFinite(item?.mean)) {
      sumConf += item.mean;
      confCount++;
    }
  }

  const srcLines = Array.isArray(result?.src)
    ? result.src.map((item) => ({
        text: String(item?.text || "").trim(),
        box: item?.box || null,
        mean: item?.mean,
      }))
    : [];

  if (!confCount) {
    for (const line of srcLines) {
      if (Number.isFinite(line.mean)) {
        sumConf += line.mean;
        confCount++;
      }
    }
  }

  return {
    text: paragraphTexts.join("\n\n").trim(),
    srcLines,
    confidence: confCount ? sumConf / confCount : undefined,
  };
}

self.addEventListener("message", async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "init") {
    try {
      if (!ocrInstance) {
        const [ort, ocrMod] = await Promise.all([import(msg.ortUrl), import(msg.esearchUrl)]);
        if (ort?.env?.wasm) {
          ort.env.wasm.wasmPaths = msg.wasmDir;
          ort.env.wasm.numThreads = 1;
          ort.env.wasm.simd = true;
        }
        if (typeof ocrMod.setOCREnv === "function") {
          ocrMod.setOCREnv({
            canvas: (w, h) => new OffscreenCanvas(w, h),
            imageData: (data, w, h) => new ImageData(data, w, h),
          });
        }
        ocrInstance = await ocrMod.init({
          ort,
          ortOption: {
            executionProviders: ["wasm"],
            graphOptimizationLevel: "all",
          },
          det: {
            input: new Uint8Array(msg.detBuffer),
          },
          rec: {
            input: new Uint8Array(msg.recBuffer),
            decodeDic: msg.dictText,
            imgh: 48,
            optimize: { space: true },
          },
        });
      }
      self.postMessage({ type: "ready", id: msg.id });
    } catch (error) {
      ocrInstance = null;
      self.postMessage({
        type: "error",
        id: msg.id,
        message: error?.message || String(error),
      });
    }
    return;
  }

  if (msg.type === "recognize") {
    try {
      if (!ocrInstance) throw new Error("OCR 会话尚未初始化");
      const imageData = new ImageData(new Uint8ClampedArray(msg.buffer), msg.width, msg.height);
      const raw = await ocrInstance.ocr(imageData);
      const summary = summarizeResult(raw);
      self.postMessage({ type: "result", id: msg.id, ...summary });
    } catch (error) {
      self.postMessage({
        type: "error",
        id: msg.id,
        message: error?.message || String(error),
      });
    }
  }
});
