// polyfills.ts — Electron renderer 兼容层
// 必须在所有其他模块之前加载（main.ts 第一个 import）

// ── AbortSignal compat ──
// SDK 内部 bundles EventEmitter，其 setMaxListeners() 检查
// target instanceof EventTarget。Electron 旧版中此检查可能失败。
// 给 AbortSignal.prototype 加必要方法 + window.onerror 兜底。
(function patchAbortSignal() {
  const sigProto = AbortSignal.prototype as any;
  if (!sigProto.ref) {
    sigProto.ref = function () { return this; };
    sigProto.unref = function () { return this; };
    sigProto.hasRef = function () { return true; };
  }
  // Last-resort: suppress uncaught AbortSignal compat errors
  // so the SDK can continue running despite the setMaxListeners failure
  window.addEventListener("error", (e) => {
    if (e.message?.includes("eventTargets")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return false;
    }
  });
})();

// ── Timer polyfill: setTimeout/setInterval 返回 .unref() 兼容对象 ──
// SDK 内部调用 setTimeout(...).unref()，但 Electron renderer 的
// setTimeout 返回 number。包装为 Node.js Timeout-like 对象并确保
// clearTimeout/clearInterval 能解包。
(function patchTimers() {
  const timerIds = new WeakMap<object, number>();

  const _setTimeout = globalThis.setTimeout.bind(globalThis);
  const _setInterval = globalThis.setInterval.bind(globalThis);
  const _clearTimeout = globalThis.clearTimeout.bind(globalThis);
  const _clearInterval = globalThis.clearInterval.bind(globalThis);

  function unwrap(id: any): number {
    if (typeof id === "object" && id !== null && timerIds.has(id)) {
      return timerIds.get(id)!;
    }
    return id as number;
  }

  function makeWrapper(realId: number) {
    const wrapper = {
      ref() { return wrapper; },
      unref() { return wrapper; },
      hasRef() { return true; },
      refresh() { return wrapper; },
    };
    timerIds.set(wrapper, realId);
    return wrapper;
  }

  (globalThis as any).setTimeout = function (
    cb: (...args: any[]) => void,
    ms?: number,
    ...args: any[]
  ): any {
    if (typeof cb !== "function") return (_setTimeout as any)(cb, ms);
    return makeWrapper((_setTimeout as any)(cb, ms, ...args) as number);
  };

  (globalThis as any).setInterval = function (
    cb: (...args: any[]) => void,
    ms?: number,
    ...args: any[]
  ): any {
    if (typeof cb !== "function") return (_setInterval as any)(cb, ms);
    return makeWrapper((_setInterval as any)(cb, ms, ...args) as number);
  };

  globalThis.clearTimeout = function (id: any) {
    return _clearTimeout(unwrap(id) as any);
  } as typeof clearTimeout;

  globalThis.clearInterval = function (id: any) {
    return _clearInterval(unwrap(id) as any);
  } as typeof clearInterval;
})();
