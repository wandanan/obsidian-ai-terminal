// polyfills.ts — Electron renderer compatibility layer
// Must be loaded before all other modules (first import in main.ts)

// ── Patch events.setMaxListeners for AbortSignal cross-realm compat ──
// The SDK calls events.setMaxListeners(50, abortSignal). In Electron's
// renderer, the browser's AbortSignal is NOT instanceof Node.js's EventTarget
// (cross-realm), so the Node.js function throws TypeError. Since browser
// AbortSignal doesn't need max listener management (no warnings), we filter
// out non-EventEmitter targets from the call.
(function patchSetMaxListeners() {
  try {
    const events = require("node:events") as any;
    const orig = events.setMaxListeners;
    if (typeof orig !== "function") return;

    events.setMaxListeners = function (
      this: any,
      n: number,
      ...targets: any[]
    ): any {
      const emitters = targets.filter((t: any) => t instanceof events.EventEmitter);
      if (emitters.length > 0) {
        return orig.call(this, n, ...emitters);
      }
      // targets are all browser EventTargets (AbortSignal etc.) — no-op
    };
  } catch {
    // require("node:events") unavailable (sandboxed renderer) — skip
  }
})();

// ── AbortSignal compat ──
// Add Node.js timer-like methods to AbortSignal.prototype so SDK code
// that calls signal.ref() / signal.unref() / signal.hasRef() doesn't crash.
(function patchAbortSignal() {
  const sigProto = AbortSignal.prototype as any;
  if (!sigProto.ref) {
    sigProto.ref = function () { return this; };
    sigProto.unref = function () { return this; };
    sigProto.hasRef = function () { return true; };
  }

  // Last-resort: suppress uncaught AbortSignal compat errors
  window.addEventListener("error", (e: ErrorEvent) => {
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
