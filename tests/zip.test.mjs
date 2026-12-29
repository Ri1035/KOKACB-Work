import assert from "node:assert/strict";
// ZIP 写入器测试：结构、CRC、UTF-8 文件名与中央目录。
import test from "node:test";
import { crc32, createZip, readZipDirectory } from "../site/caj/src/core/zip.js";

const encoder = new TextEncoder();

test("CRC-32 与已知值一致", () => {
  assert.equal(crc32(encoder.encode("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test("归档条目名按 UTF-8 编码并可原样读回", async () => {
  const zip = createZip([
    { name: "论文A.pdf", data: encoder.encode("first") },
    { name: "论文A (2).pdf", data: encoder.encode("second") },
  ]);
  const bytes = new Uint8Array(await zip.arrayBuffer());
  const dir = readZipDirectory(bytes);
  assert.ok(dir, "应能读出中央目录");
  assert.deepEqual(
    dir.map((entry) => entry.name),
    ["论文A.pdf", "论文A (2).pdf"],
  );
  assert.equal(zip.type, "application/zip");
});

test("归档记录的 CRC 与长度与原文一致", async () => {
  const first = encoder.encode("%PDF-1.4 body one");
  const second = encoder.encode("%PDF-1.4 body two 中文");
  const bytes = new Uint8Array(
    await createZip([
      { name: "a.pdf", data: first },
      { name: "b.pdf", data: second },
    ]).arrayBuffer(),
  );
  const dir = readZipDirectory(bytes);
  assert.deepEqual(
    dir.map((entry) => entry.crc),
    [crc32(first), crc32(second)],
  );
  assert.deepEqual(
    dir.map((entry) => entry.size),
    [first.length, second.length],
  );
});

test("首个本地文件头位于中央目录记录的偏移处", async () => {
  const data = encoder.encode("payload");
  const bytes = new Uint8Array(await createZip([{ name: "x.pdf", data }]).arrayBuffer());
  const [entry] = readZipDirectory(bytes);
  assert.equal(entry.localOffset, 0);
  assert.equal(bytes[entry.localOffset], 0x50); // 'P'
  assert.equal(bytes[entry.localOffset + 1], 0x4b); // 'K'
});

test("空归档仍产生合法的结束记录", async () => {
  const bytes = new Uint8Array(await createZip([]).arrayBuffer());
  const dir = readZipDirectory(bytes);
  assert.ok(dir);
  assert.equal(dir.length, 0);
});
