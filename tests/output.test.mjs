import assert from "node:assert/strict";
// 输出通道测试：用内存版 OPFS 复现磁盘暂存路径（写入、收尾、释放与回退）。
import test from "node:test";
import { createOutputSink, memorySink, opfsSink } from "../site/caj/src/platform/output.js";

/** 极简 OPFS 双实体：只实现被测代码实际用到的接口 */
function createFakeStorage() {
  const files = new Map();

  const root = {
    async getFileHandle(name, { create } = {}) {
      if (!files.has(name)) {
        if (!create) throw new Error(`missing ${name}`);
        files.set(name, new Uint8Array(0));
      }
      return {
        async createWritable() {
          const buffer = [];
          return {
            getWriter() {
              return {
                ready: Promise.resolve(),
                async write(bytes) {
                  buffer.push(new Uint8Array(bytes));
                },
                async close() {
                  const total = buffer.reduce((sum, chunk) => sum + chunk.length, 0);
                  const merged = new Uint8Array(total);
                  let offset = 0;
                  for (const chunk of buffer) {
                    merged.set(chunk, offset);
                    offset += chunk.length;
                  }
                  files.set(name, merged);
                },
              };
            },
          };
        },
        async getFile() {
          return new Blob([files.get(name) ?? new Uint8Array(0)], { type: "application/pdf" });
        },
      };
    },
    async removeEntry(name) {
      if (!files.has(name)) throw new Error("NotFoundError");
      files.delete(name);
    },
  };

  return {
    storage: {
      async getDirectory() {
        return root;
      },
    },
    files,
  };
}

test("强制 OPFS 时输出走磁盘通道且字节完整", async () => {
  const { storage, files } = createFakeStorage();
  const output = await createOutputSink(1024, Number.MAX_SAFE_INTEGER, { storage, force: "opfs" });
  assert.equal(output.kind, "opfs");

  const payload = new TextEncoder().encode("%PDF-1.4 disk backed");
  const accepted = await output.sink.writeChunk(payload);
  assert.equal(accepted, payload.length);
  await output.sink.flush();

  const file = await output.finish();
  assert.equal(file.size, payload.length);
  assert.equal(bytesOf(await file.arrayBuffer()), bytesOf(payload.buffer));
  assert.equal(files.size, 1);

  await output.dispose();
  assert.equal(files.size, 0);
});

test("释放操作幂等，重复调用不抛错", async () => {
  const { storage, files } = createFakeStorage();
  const output = await opfsSink(storage);
  await output.sink.writeChunk(new Uint8Array([1]));
  await output.finish();
  await output.dispose();
  await output.dispose();
  assert.equal(files.size, 0);
});

test("超过阈值时自动选择 OPFS", async () => {
  const { storage } = createFakeStorage();
  const output = await createOutputSink(2048, 1024, { storage });
  assert.equal(output.kind, "opfs");
  await output.dispose();
});

test("低于阈值时留在内存通道", async () => {
  const { storage, files } = createFakeStorage();
  const output = await createOutputSink(512, 1024, { storage });
  assert.equal(output.kind, "memory");
  const bytes = new TextEncoder().encode("small");
  await output.sink.writeChunk(bytes);
  const blob = await output.finish();
  assert.equal(blob.size, bytes.length);
  assert.equal(files.size, 0);
});

test("存储不可用时回退内存且不抛错", async () => {
  const output = await createOutputSink(4096, 1024, { storage: {}, force: "opfs" });
  assert.equal(output.kind, "memory");
  await output.sink.writeChunk(new Uint8Array([1, 2, 3]));
  assert.equal((await output.finish()).size, 3);
});

test("强制内存时忽略阈值", async () => {
  const { storage } = createFakeStorage();
  const output = await createOutputSink(4096, 1024, { storage, force: "memory" });
  assert.equal(output.kind, "memory");
});

test("内存通道累积多次写入且保持顺序", async () => {
  const output = memorySink();
  await output.sink.writeChunk(new TextEncoder().encode("AB"));
  await output.sink.writeChunk(new TextEncoder().encode("CD"));
  const blob = await output.finish();
  assert.equal(await blob.text(), "ABCD");
  assert.equal(blob.type, "application/pdf");
});

function bytesOf(buffer) {
  return Array.from(new Uint8Array(buffer)).join(",");
}
