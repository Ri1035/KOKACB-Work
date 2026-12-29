// R2 Pages Function 辅助逻辑单元测试：校验命名空间隔离、防穿越、HEAD、Range 与 304。
import assert from "node:assert/strict";
import test from "node:test";
import { resolveScopedKey, serveR2Object } from "../functions/_lib/r2.js";

function createMockBucket(map) {
  return {
    async head(key) {
      const entry = map.get(key);
      if (!entry) return null;
      return {
        size: entry.bytes.byteLength,
        httpEtag: entry.etag,
        writeHttpMetadata() {},
      };
    },
    async get(key, options) {
      const entry = map.get(key);
      if (!entry) return null;
      const slice = options?.range
        ? entry.bytes.subarray(options.range.offset, options.range.offset + options.range.length)
        : entry.bytes;
      return {
        size: entry.bytes.byteLength,
        httpEtag: entry.etag,
        body: slice,
        writeHttpMetadata() {},
      };
    },
  };
}

test("resolveScopedKey 严格限制在 kokacb-work/ 前缀并阻止路径穿越", () => {
  assert.equal(resolveScopedKey("models/manifest.json"), "kokacb-work/models/manifest.json");
  assert.equal(
    resolveScopedKey("fonts/caj2pdf-fonts-v1.bin"),
    "kokacb-work/fonts/caj2pdf-fonts-v1.bin",
  );
  assert.equal(resolveScopedKey("../ai-matte/v1/model.onnx"), null);
  assert.equal(resolveScopedKey("models/../../secret"), null);
  assert.equal(resolveScopedKey("models/%2e%2e/other"), null);
  assert.equal(resolveScopedKey(""), null);
});

test("serveR2Object 支持 GET / HEAD / Range / ETag 304 并返回 CORP 同源头", async () => {
  const bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const bucket = createMockBucket(
    new Map([["kokacb-work/models/test.bin", { bytes, etag: '"etag-1"' }]]),
  );
  const env = { R2_BUCKET: bucket };

  const headRes = await serveR2Object(
    {
      request: new Request("https://kokacb-work.pages.dev/r2/models/test.bin", { method: "HEAD" }),
      env,
    },
    "kokacb-work/models/test.bin",
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get("content-length"), "10");
  assert.equal(headRes.headers.get("cross-origin-resource-policy"), "same-origin");

  const rangeRes = await serveR2Object(
    {
      request: new Request("https://kokacb-work.pages.dev/r2/models/test.bin", {
        headers: { Range: "bytes=2-5" },
      }),
      env,
    },
    "kokacb-work/models/test.bin",
  );
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers.get("content-range"), "bytes 2-5/10");
  assert.deepEqual(new Uint8Array(await rangeRes.arrayBuffer()), new Uint8Array([2, 3, 4, 5]));

  const notModified = await serveR2Object(
    {
      request: new Request("https://kokacb-work.pages.dev/r2/models/test.bin", {
        headers: { "If-None-Match": '"etag-1"' },
      }),
      env,
    },
    "kokacb-work/models/test.bin",
  );
  assert.equal(notModified.status, 304);

  const missing = await serveR2Object(
    { request: new Request("https://kokacb-work.pages.dev/r2/models/none.bin"), env },
    "kokacb-work/models/none.bin",
  );
  assert.equal(missing.status, 404);
});

test("serveR2Object 为 OCR Worker 资源下发 COEP 头而不影响图谱资源", async () => {
  const bytes = new TextEncoder().encode("export default {};");
  const bucket = createMockBucket(
    new Map([
      ["kokacb-work/vendor/ocr/ort-wasm-simd-threaded.mjs", { bytes, etag: '"ocr-1"' }],
      ["kokacb-work/vendor/graph/g6.min.js", { bytes, etag: '"g6-1"' }],
    ]),
  );
  const env = { R2_BUCKET: bucket };

  const ocrRes = await serveR2Object(
    {
      request: new Request(
        "https://kokacb-work.pages.dev/r2/vendor/ocr/ort-wasm-simd-threaded.mjs",
      ),
      env,
    },
    "kokacb-work/vendor/ocr/ort-wasm-simd-threaded.mjs",
  );
  assert.equal(ocrRes.status, 200);
  assert.equal(ocrRes.headers.get("cross-origin-embedder-policy"), "require-corp");
  assert.equal(ocrRes.headers.get("cross-origin-resource-policy"), "same-origin");

  const graphRes = await serveR2Object(
    {
      request: new Request("https://kokacb-work.pages.dev/r2/vendor/graph/g6.min.js"),
      env,
    },
    "kokacb-work/vendor/graph/g6.min.js",
  );
  assert.equal(graphRes.status, 200);
  assert.equal(graphRes.headers.get("cross-origin-embedder-policy"), null);
});
