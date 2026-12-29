import assert from "node:assert/strict";
// 归档通道测试：OPFS 流式写入、内存回退、清理时机与错误传播。
import test from "node:test";
import { readZipDirectory } from "../site/caj/src/core/zip.js";
import { saveArchive } from "../site/caj/src/platform/archive.js";

/** 内存版 OPFS：只实现归档路径用到的接口 */
function createFakeStorage() {
  const files = new Map();
  return {
    files,
    storage: {
      async getDirectory() {
        return {
          async getFileHandle(name, { create } = {}) {
            if (!files.has(name) && !create) throw new Error("missing");
            if (!files.has(name)) files.set(name, new Uint8Array(0));
            return {
              async createWritable() {
                const chunks = [];
                return {
                  getWriter: () => ({
                    ready: Promise.resolve(),
                    async write(bytes) {
                      chunks.push(new Uint8Array(bytes));
                    },
                    async close() {
                      const total = chunks.reduce((sum, c) => sum + c.length, 0);
                      const merged = new Uint8Array(total);
                      let offset = 0;
                      for (const chunk of chunks) {
                        merged.set(chunk, offset);
                        offset += chunk.length;
                      }
                      files.set(name, merged);
                    },
                    async abort() {},
                  }),
                };
              },
              async getFile() {
                return new Blob([files.get(name) ?? new Uint8Array(0)], {
                  type: "application/zip",
                });
              },
            };
          },
          async removeEntry(name) {
            files.delete(name);
          },
        };
      },
    },
  };
}

const items = [
  { name: "甲.pdf", blob: new Blob([]) },
  { name: "乙.pdf", blob: new Blob([]) },
];

test("OPFS 可用时走磁盘通道，归档内容可解析", async () => {
  const { storage, files } = createFakeStorage();
  let saved = null;
  const result = await saveArchive(
    [
      { name: "甲.pdf", blob: new Blob([new TextEncoder().encode("%PDF-1.4 a")]) },
      { name: "乙.pdf", blob: new Blob([new TextEncoder().encode("%PDF-1.4 bb")]) },
    ],
    "批次.zip",
    { storage, onSave: (blob, name) => (saved = { blob, name }), cleanupDelayMs: 5 },
  );

  assert.equal(result.mode, "opfs");
  assert.equal(result.entries, 2);
  assert.equal(saved.name, "批次.zip");
  assert.equal(saved.blob.type, "application/zip");

  const stored = [...files.values()][0];
  const dir = readZipDirectory(stored);
  assert.deepEqual(
    dir.map((entry) => entry.name),
    ["甲.pdf", "乙.pdf"],
  );
  assert.equal(result.bytes, stored.length);

  // 延迟清理后不应残留临时文件
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(files.size, 0);
});

test("OPFS 通道会转发归档进度", async () => {
  const { storage } = createFakeStorage();
  const seen = [];
  await saveArchive(
    [{ name: "甲.pdf", blob: new Blob([new TextEncoder().encode("%PDF-1.4 a")]) }],
    "进度.zip",
    {
      storage,
      onSave: () => {},
      cleanupDelayMs: 0,
      onProgress: (written, total) => seen.push([written, total]),
    },
  );
  assert.ok(seen.length > 0);
  assert.ok(seen[0][1] > 0);
  assert.equal(seen[seen.length - 1][0], seen[seen.length - 1][1]);
});

test("OPFS 不可用时回退内存通道且仍产出合法归档", async () => {
  let saved = null;
  const result = await saveArchive(items, "回退.zip", {
    storage: {},
    onSave: (blob, name) => (saved = { blob, name }),
  });

  assert.equal(result.mode, "memory");
  assert.equal(saved.name, "回退.zip");
  const bytes = new Uint8Array(await saved.blob.arrayBuffer());
  const dir = readZipDirectory(bytes);
  assert.deepEqual(
    dir.map((entry) => entry.name),
    ["甲.pdf", "乙.pdf"],
  );
});

test("存储写入失败但不属于资源上限时回退内存", async () => {
  const brokenStorage = {
    async getDirectory() {
      throw new Error("quota exceeded");
    },
  };
  let saved = null;
  const result = await saveArchive(items, "回退.zip", {
    storage: brokenStorage,
    onSave: (blob) => (saved = blob),
  });
  assert.equal(result.mode, "memory");
  assert.ok(saved.size > 0);
});

test("资源上限错误向上抛出，不被回退掩盖", async () => {
  const { storage } = createFakeStorage();
  const huge = {
    name: "huge.pdf",
    blob: { size: 5 * 1024 ** 3, stream: () => new Blob([]).stream() },
  };
  await assert.rejects(
    () => saveArchive([huge], "失败.zip", { storage, onSave: () => {} }),
    (error) => error.code === "ZIP_TOO_LARGE",
  );
});
