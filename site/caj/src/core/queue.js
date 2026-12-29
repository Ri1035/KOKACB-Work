// 批量转换队列：条目状态机 + 有界并发调度。
// 纯逻辑模块：不依赖 DOM、不依赖浏览器 API，转换器由外部注入，便于独立测试。

export const STATUS = {
  queued: "queued",
  running: "running",
  done: "done",
  failed: "failed",
  cancelled: "cancelled",
};

function createItem(file, id) {
  return {
    id,
    file,
    name: file.name,
    size: file.size,
    status: STATUS.queued,
    stage: "排队",
    fraction: 0,
    sink: null,
    info: null,
    report: null,
    blob: null,
    dispose: null,
    error: null,
    controller: null,
  };
}

/**
 * @param {object} options
 * @param {(file: File, ctx: { signal: AbortSignal, update: (patch: object) => void }) => Promise<{ report: object, blob: Blob }>} options.convert
 * @param {number} [options.concurrency] 同时进行的转换数量上限
 * @param {(items: object[]) => void} [options.onChange] 状态变化回调
 */
export function createQueue({ convert, concurrency = 2, onChange = () => {} }) {
  const items = [];
  let sequence = 0;
  let active = 0;

  const notify = () => onChange(items);

  function find(id) {
    return items.find((item) => item.id === id);
  }

  /** 释放条目的磁盘暂存（若使用 OPFS） */
  function release(item) {
    const dispose = item.dispose;
    item.dispose = null;
    if (dispose)
      Promise.resolve()
        .then(dispose)
        .catch(() => {});
  }

  function reset(item) {
    release(item);
    item.status = STATUS.queued;
    item.stage = "排队";
    item.fraction = 0;
    item.sink = null;
    item.error = null;
    item.report = null;
    item.blob = null;
  }

  function pump() {
    while (active < concurrency) {
      const next = items.find((item) => item.status === STATUS.queued);
      if (!next) return;
      start(next);
    }
  }

  function start(item) {
    active += 1;
    item.status = STATUS.running;
    item.stage = "准备内核";
    item.fraction = 0;
    item.controller = new AbortController();
    notify();

    convert(item.file, {
      signal: item.controller.signal,
      update: (patch) => {
        Object.assign(item, patch);
        notify();
      },
    })
      .then(({ report, blob, dispose }) => {
        item.report = report;
        item.blob = blob;
        item.dispose = dispose || null;
        item.status = STATUS.done;
        item.stage = "完成";
        item.fraction = 1;
      })
      .catch((error) => {
        const aborted = error?.name === "AbortError" || error?.code === "CANCELLED";
        item.status = aborted ? STATUS.cancelled : STATUS.failed;
        item.stage = aborted ? "已取消" : "失败";
        item.error = aborted ? null : error;
      })
      .finally(() => {
        active -= 1;
        item.controller = null;
        notify();
        pump();
      });
  }

  return {
    items,

    get concurrency() {
      return concurrency;
    },

    /** 追加文件并立即调度 */
    add(files) {
      for (const file of files) items.push(createItem(file, ++sequence));
      notify();
      pump();
    },

    retry(id) {
      const item = find(id);
      if (!item || item.status === STATUS.running || item.status === STATUS.done) return;
      reset(item);
      notify();
      pump();
    },

    retryFailed() {
      for (const item of items) {
        if (item.status === STATUS.failed || item.status === STATUS.cancelled) reset(item);
      }
      notify();
      pump();
    },

    cancel(id) {
      const item = find(id);
      if (!item) return;
      if (item.status === STATUS.running) item.controller?.abort();
      else if (item.status === STATUS.queued) {
        item.status = STATUS.cancelled;
        item.stage = "已取消";
        notify();
      }
    },

    cancelAll() {
      for (const item of items) {
        if (item.status === STATUS.running) item.controller?.abort();
        else if (item.status === STATUS.queued) {
          item.status = STATUS.cancelled;
          item.stage = "已取消";
        }
      }
      notify();
    },

    /** 移除已结束的条目（完成 / 失败 / 取消），进行中的保留 */
    clearFinished() {
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.status !== STATUS.queued && item.status !== STATUS.running) {
          release(item);
          items.splice(i, 1);
        }
      }
      notify();
    },

    /** 取消全部并清空列表 */
    reset() {
      for (const item of items) {
        if (item.status === STATUS.running) item.controller?.abort();
        release(item);
      }
      items.length = 0;
      notify();
    },
  };
}

/** 统计队列概况，供汇总条与工具栏按钮使用 */
export function summarize(items) {
  const counts = { total: items.length, queued: 0, running: 0, done: 0, failed: 0, cancelled: 0 };
  let outputBytes = 0;
  for (const item of items) {
    if (counts[item.status] !== undefined) counts[item.status] += 1;
    if (item.status === STATUS.done && item.blob) outputBytes += item.blob.size;
  }
  counts.outputBytes = outputBytes;
  return counts;
}
