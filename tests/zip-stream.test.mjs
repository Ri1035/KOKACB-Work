import assert from "node:assert/strict";
// 流式归档测试：与非流式结果逐字节一致、多块 CRC、长度校验与上限保护。
import test from "node:test";
import { zipStream } from "../site/caj/src/core/zip-stream.js";
import { createZip, readZipDirectory } from "../site/caj/src/core/zip.js";

const DATE = new Date(2026, 9, 17, 9, 35, 0);
const encoder = new TextEncoder();

function makeEntry(name, bytes, chunkSize = 65536) {
  return {
    name,
    size: bytes.length,
    // 每次调用都返回新的迭代器，保证 CRC 与写出两遍读取互不影响
    chunks: async function* () {
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        yield bytes.subarray(offset, offset + chunkSize);
      }
    },
  };
}

async function collect(generator) {
  const parts = [];
  for await (const chunk of generator) parts.push(Buffer.from(chunk));
  return Buffer.concat(parts);
}

test("流式输出与非流式输出逐字节一致", async () => {
  const first = encoder.encode("%PDF-1.4 first body");
  const second = encoder.encode("%PDF-1.4 second body 中文");
  const streamed = await collect(
    zipStream([makeEntry("论文A.pdf", first), makeEntry("论文A (2).pdf", second)], { date: DATE }),
  );
  const memory = Buffer.from(
    await createZip(
      [
        { name: "论文A.pdf", data: first },
        { name: "论文A (2).pdf", data: second },
      ],
      { date: DATE },
    ).arrayBuffer(),
  );
  assert.deepEqual(streamed, memory);
});

test("多块数据的分块 CRC 与整块一致", async () => {
  const payload = encoder.encode("x".repeat(200_000) + "中文尾巴");
  const streamed = await collect(zipStream([makeEntry("big.pdf", payload, 4096)], { date: DATE }));
  const whole = Buffer.from(
    await createZip([{ name: "big.pdf", data: payload }], { date: DATE }).arrayBuffer(),
  );
  assert.deepEqual(streamed, whole);
});

test("中央目录可被独立解析且文件名往返正确", async () => {
  const bytes = await collect(
    zipStream(
      [makeEntry("甲.pdf", encoder.encode("a")), makeEntry("乙.pdf", encoder.encode("bb"))],
      {
        date: DATE,
      },
    ),
  );
  const dir = readZipDirectory(new Uint8Array(bytes));
  assert.ok(dir);
  assert.deepEqual(
    dir.map((entry) => entry.name),
    ["甲.pdf", "乙.pdf"],
  );
  assert.deepEqual(
    dir.map((entry) => entry.size),
    [1, 2],
  );
});

test("空归档产生合法的结束记录", async () => {
  const bytes = await collect(zipStream([], { date: DATE }));
  const dir = readZipDirectory(new Uint8Array(bytes));
  assert.ok(dir);
  assert.equal(dir.length, 0);
  assert.equal(bytes.length, 22);
});

test("进度回调单调递增，预算总量与实际输出一致", async () => {
  const encoder2 = new TextEncoder();
  const entries = [
    makeEntry("甲.pdf", new Uint8Array(70_000), 8192),
    makeEntry("乙.pdf", encoder2.encode("bb")),
  ];
  const events = [];
  const bytes = await collect(
    zipStream(entries, {
      date: DATE,
      onProgress: (written, total) => events.push([written, total]),
    }),
  );
  assert.ok(events.length > 0);
  const total = events[0][1];
  assert.equal(total, bytes.length, "预算总量应等于实际归档长度");
  assert.equal(events[events.length - 1][0], bytes.length);
  for (let i = 1; i < events.length; i += 1) {
    assert.ok(events[i][0] >= events[i - 1][0], "进度不应回退");
  }
});

test("条目实际长度与声明不符时报错", async () => {
  const entry = {
    name: "wrong.pdf",
    size: 100,
    chunks: async function* () {
      yield encoder.encode("only ten!!");
    },
  };
  await assert.rejects(
    () => collect(zipStream([entry], { date: DATE })),
    (error) => error.code === "ZIP_SIZE_MISMATCH",
  );
});

test("超过 4 GiB 的单条目在读取前即被拒绝", async () => {
  let read = false;
  const entry = {
    name: "huge.pdf",
    size: 5 * 1024 ** 3,
    chunks: async function* () {
      read = true;
      yield new Uint8Array(0);
    },
  };
  await assert.rejects(
    () => collect(zipStream([entry], { date: DATE })),
    (error) => error.code === "ZIP_TOO_LARGE",
  );
  assert.equal(read, false, "应在读取数据前拒绝");
});

test("条目数量超过上限时报错", async () => {
  const entries = Array.from({ length: 65_536 }, (_, i) =>
    makeEntry(`${i}.pdf`, encoder.encode("")),
  );
  await assert.rejects(
    () => collect(zipStream(entries, { date: DATE })),
    (error) => error.code === "ZIP_TOO_MANY_ENTRIES",
  );
});
