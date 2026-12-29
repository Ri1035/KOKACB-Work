import assert from "node:assert/strict";
// 批量队列测试：有界并发、状态迁移、重试、取消与暂存释放。
import test from "node:test";
import { STATUS, createQueue, summarize } from "../site/caj/src/core/queue.js";

const makeFile = (name) => new File([new Uint8Array([1, 2, 3])], name);

function waitIdle(queue) {
  return new Promise((resolve) => {
    const poll = () => {
      const stats = summarize(queue.items);
      if (stats.queued === 0 && stats.running === 0) resolve();
      else setTimeout(poll, 5);
    };
    poll();
  });
}

function delayedConvert({ failOnce = [], alwaysFail = [], delay = 10, peak }) {
  let inFlight = 0;
  const attempts = new Map();
  return (file, { signal }) =>
    new Promise((resolve, reject) => {
      const attempt = (attempts.get(file.name) || 0) + 1;
      attempts.set(file.name, attempt);

      if (alwaysFail.includes(file.name)) {
        const error = new Error("not a document");
        error.code = "UNSUPPORTED_FORMAT";
        reject(error);
        return;
      }
      if (failOnce.includes(file.name) && attempt === 1) {
        const error = new Error("failed on first attempt");
        error.code = "MALFORMED_CAJ";
        reject(error);
        return;
      }

      inFlight += 1;
      peak.value = Math.max(peak.value, inFlight);
      let settled = false;
      const timer = setTimeout(() => {
        settled = true;
        inFlight -= 1;
        const dispose = async () => {};
        resolve({
          report: { format: "caj", pagesConverted: 7 },
          blob: new Blob([file.name]),
          dispose,
        });
      }, delay);
      signal.addEventListener("abort", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        inFlight -= 1;
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      });
    });
}

test("并发数不超过配置上限", async () => {
  const peak = { value: 0 };
  const queue = createQueue({ convert: delayedConvert({ peak }), concurrency: 2 });
  queue.add([makeFile("a.caj"), makeFile("b.caj"), makeFile("c.caj"), makeFile("d.caj")]);
  await waitIdle(queue);
  assert.equal(peak.value, 2);
  assert.equal(summarize(queue.items).done, 4);
});

test("失败与成功分别计数，且输出体积可汇总", async () => {
  const peak = { value: 0 };
  const queue = createQueue({
    convert: delayedConvert({ alwaysFail: ["bad.caj"], peak }),
    concurrency: 2,
  });
  queue.add([makeFile("a.caj"), makeFile("bad.caj")]);
  await waitIdle(queue);
  const stats = summarize(queue.items);
  assert.equal(stats.done, 1);
  assert.equal(stats.failed, 1);
  assert.equal(stats.outputBytes, Buffer.byteLength("a.caj"));
  assert.equal(queue.items[1].error.code, "UNSUPPORTED_FORMAT");
});

test("重试失败项：仅首次失败的条目在重试后成功", async () => {
  const peak = { value: 0 };
  const queue = createQueue({
    convert: delayedConvert({ failOnce: ["flaky.caj"], peak }),
    concurrency: 1,
  });
  queue.add([makeFile("flaky.caj")]);
  await waitIdle(queue);
  assert.equal(queue.items[0].status, STATUS.failed);

  queue.retryFailed();
  await waitIdle(queue);
  assert.equal(queue.items[0].status, STATUS.done);
});

test("取消运行中的条目进入 cancelled 终态", async () => {
  const peak = { value: 0 };
  const queue = createQueue({ convert: delayedConvert({ delay: 200, peak }), concurrency: 1 });
  queue.add([makeFile("slow.pdf")]);
  queue.cancel(queue.items[0].id);
  await waitIdle(queue);
  assert.equal(queue.items[0].status, STATUS.cancelled);
});

test("清除已完成会移除终态条目并调用其释放函数", async () => {
  const peak = { value: 0 };
  const queue = createQueue({ convert: delayedConvert({ peak }), concurrency: 1 });
  queue.add([makeFile("done.pdf")]);
  await waitIdle(queue);

  let released = false;
  queue.items[0].dispose = async () => {
    released = true;
  };

  queue.clearFinished();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(queue.items.length, 0);
  assert.equal(released, true);
});

test("清空队列会释放所有条目的暂存", async () => {
  const peak = { value: 0 };
  const queue = createQueue({ convert: delayedConvert({ peak }), concurrency: 1 });
  queue.add([makeFile("x.pdf"), makeFile("y.pdf")]);
  await waitIdle(queue);

  let released = 0;
  for (const item of queue.items)
    item.dispose = async () => {
      released += 1;
    };

  queue.reset();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(released, 2);
  assert.equal(queue.items.length, 0);
});
