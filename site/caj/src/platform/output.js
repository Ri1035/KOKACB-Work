// 输出通道：按体积在「内存累积」与「OPFS 磁盘暂存」之间选择。
// 大文件的输出不再整体驻留 JS 堆，转换结束后由磁盘上的文件直接生成下载。
// 存储对象可注入，便于在 Node 中用内存版 OPFS 复现同一套逻辑。

/** 测试与诊断用的强制通道：?sink=opfs 或 ?sink=memory */
function forcedMode() {
  const mode = new URLSearchParams(globalThis.location?.search ?? "").get("sink");
  return mode === "opfs" || mode === "memory" ? mode : null;
}

export function memorySink() {
  const chunks = [];
  return {
    kind: "memory",
    sink: {
      async writeChunk(bytes) {
        chunks.push(bytes);
        return bytes.byteLength;
      },
      async flush() {},
    },
    finish: async () => new Blob(chunks, { type: "application/pdf" }),
    dispose: async () => {},
  };
}

/**
 * OPFS 暂存通道。
 * @param {{ getDirectory: () => Promise<any> }} storage 具备 OPFS 语义的存储对象
 */
export async function opfsSink(storage) {
  if (typeof storage?.getDirectory !== "function") throw new Error("OPFS 不可用");

  const root = await storage.getDirectory();
  const name = `caj2pdf-out-${crypto.randomUUID()}.pdf`;
  const handle = await root.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  const writer = writable.getWriter();
  let disposed = false;

  return {
    kind: "opfs",
    sink: {
      async writeChunk(bytes) {
        await writer.write(bytes);
        return bytes.byteLength;
      },
      async flush() {
        await writer.ready;
      },
    },
    finish: async () => {
      await writer.close();
      return handle.getFile();
    },
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      try {
        await root.removeEntry(name);
      } catch {
        // 已由浏览器回收，忽略
      }
    },
  };
}

/**
 * 创建输出通道：超过阈值优先 OPFS，不可用时回退内存。
 * @param {number} inputSize 输入文件体积
 * @param {number} threshold 超过该体积即尝试 OPFS
 * @param {{ storage?: object, force?: "opfs" | "memory" | null }} [options]
 */
export async function createOutputSink(inputSize, threshold, options = {}) {
  const forced = options.force === undefined ? forcedMode() : options.force;
  const storage = options.storage ?? globalThis.navigator?.storage;
  const preferOpfs = forced === "opfs" || (forced !== "memory" && inputSize >= threshold);

  if (preferOpfs) {
    try {
      return await opfsSink(storage);
    } catch {
      // 旧浏览器、非安全上下文或配额不足时退回内存通道
      return memorySink();
    }
  }
  return memorySink();
}
