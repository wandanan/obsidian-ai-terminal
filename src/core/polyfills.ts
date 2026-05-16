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

// ── Timer polyfill: add .unref() / .ref() to Number.prototype ──
// SDK calls setTimeout(...).unref() (Node.js pattern). In Electron's
// renderer, setTimeout returns a number, so number.unref() fails.
//
// Instead of replacing global setTimeout (which breaks CM6 / Obsidian
// typeof-checks on timer IDs), we add no-op .ref/.unref/.hasRef/.refresh
// to Number.prototype. When the SDK calls setTimeout(cb, ms).unref(),
// JavaScript auto-boxes the returned number to a Number object, finds
// the method on the prototype, and calls it — all without changing the
// global timer contract.
(function patchTimerCompat() {
  const numProto = Number.prototype as any;
  if (!numProto.unref) {
    numProto.ref = function () { return this; };
    numProto.unref = function () { return this; };
    numProto.hasRef = function () { return true; };
    numProto.refresh = function () { return this; };
  }
})();
