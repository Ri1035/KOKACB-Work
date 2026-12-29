import assert from "node:assert/strict";
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finished } from "node:stream/promises";
// 内核集成测试：用真实 caj2pdf-rust 转换合成 PDF，校验输出与错误契约。
import test from "node:test";
import { convert, inspect, loadModule, nodeWritableSink } from "caj2pdf-rust";

/** 生成一个最小但合法的单页 PDF */
function buildPdf() {
  const encoder = (text) => Buffer.from(text, "latin1");
  const stream = encoder("BT /F1 18 Tf 20 100 Td (Hello CAJ) Tj ET");
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];

  const parts = [encoder("%PDF-1.4\n")];
  const offsets = [];
  let length = parts[0].length;
  objects.forEach((body, index) => {
    offsets.push(length);
    const chunk = encoder(`${index + 1} 0 obj\n${body}\nendobj\n`);
    parts.push(chunk);
    length += chunk.length;
  });

  const xrefOffset = length;
  const count = objects.length + 1;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (const offset of offsets) xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<</Size ${count}/Root 1 0 R>>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(encoder(xref));
  return Buffer.concat(parts);
}

const wasm = await loadModule();
let workdir;

test.before(async () => {
  workdir = await mkdtemp(join(tmpdir(), "caj2pdf-test-"));
  await writeFile(join(workdir, "sample.pdf"), buildPdf());
  await writeFile(join(workdir, "unknown.bin"), "this is not a document");
});

test.after(async () => {
  if (workdir) await rm(workdir, { recursive: true, force: true });
});

async function convertToFile(input, outputName, options = {}) {
  const target = join(workdir, outputName);
  const handle = await open(target, "wx");
  const stream = handle.createWriteStream();
  try {
    const report = await convert(wasm, input, nodeWritableSink(stream), options);
    stream.end();
    await finished(stream);
    return { report, bytes: await readFile(target) };
  } finally {
    await handle.close();
  }
}

test("inspect 识别 PDF 并给出页数", async () => {
  const info = await inspect(wasm, join(workdir, "sample.pdf"));
  assert.equal(info.format, "pdf");
  assert.equal(info.pageCount, 1);
});

test("PDF 转换输出合法文件头且字节数与输入一致", async () => {
  const input = join(workdir, "sample.pdf");
  const { report, bytes } = await convertToFile(input, "out.pdf", { includeBookmarks: true });
  assert.equal(report.format, "pdf");
  assert.equal(report.pagesConverted, 1);
  assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal(Number(report.outputBytesWritten), (await readFile(input)).length);
});

test("关闭大纲选项仍能成功转换", async () => {
  const { report } = await convertToFile(join(workdir, "sample.pdf"), "no-bookmarks.pdf", {
    includeBookmarks: false,
  });
  assert.equal(report.format, "pdf");
  assert.equal(report.pagesConverted, 1);
});

test("未知格式以 UNSUPPORTED_FORMAT 拒绝", async () => {
  const handle = await open(join(workdir, "discard.pdf"), "w");
  const stream = handle.createWriteStream();
  await assert.rejects(
    () => convert(wasm, join(workdir, "unknown.bin"), nodeWritableSink(stream)),
    (error) => {
      assert.equal(error.code, "UNSUPPORTED_FORMAT");
      return true;
    },
  );
  stream.destroy();
  await handle.close();
});
