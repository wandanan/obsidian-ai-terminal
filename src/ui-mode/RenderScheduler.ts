// RenderScheduler.ts — rAF-batched render flush for ALL UI updates
//
// All DOM-mutating rendering MUST go through this scheduler so that:
// 1. Multiple rapid updates within one frame are coalesced into a single paint.
// 2. The browser gets to service input/paint between frames even during heavy streaming.
// 3. Individual render calls never block the event loop for more than ~6ms.

import type { UITab } from "./types";
import { renderContent, renderThinking, renderToolCallNow } from "./ui-components";

// ── djb2 hash (fast, non-cryptographic) ──
function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (h * 33) ^ s.charCodeAt(i);
  }
  return h >>> 0;
}

const MIN_CONTENT_RENDER_MS = 50;
const MIN_CONTENT_RENDER_LARGE_MS = 300; // Throttle large content (>30KB) more aggressively
const LARGE_CONTENT_THRESHOLD = 30000;
const MAX_FLUSH_MS = 6; // Stop flushing if we've spent >6ms in this rAF

const _lastContentHash = new WeakMap<UITab, number>();
const _lastContentRenderTime = new WeakMap<UITab, number>();

// ── Dirty flags (per tab) ──
interface DirtyFlags {
  content: boolean;
  thinking: boolean;
  toolCall: boolean;
}

const _dirty = new Map<string, DirtyFlags>();

function ensureDirty(tabId: string): DirtyFlags {
  let d = _dirty.get(tabId);
  if (!d) {
    d = { content: false, thinking: false, toolCall: false };
    _dirty.set(tabId, d);
  }
  return d;
}

export class RenderScheduler {
  private rafId = 0;
  private getTab: (id: string) => UITab | undefined;
  private _toolResultQueue = new Map<string, ToolResultDeferred[]>();
  private _toolCallQueue = new Set<string>();
  private _toolStatusQueue = new Set<string>();

  constructor(getTab: (id: string) => UITab | undefined) {
    this.getTab = getTab;
  }

  // ── Public API ──

  /** Schedule text+thinking content render. */
  scheduleFlush(tabId: string): void {
    const d = ensureDirty(tabId);
    d.content = true;
    d.thinking = true;
    this.scheduleRaf();
  }

  /** Schedule tool-call row render (new tool or updated input_json). */
  scheduleToolCallFlush(tabId: string): void {
    ensureDirty(tabId).toolCall = true;
    this._toolCallQueue.add(tabId);
    this.scheduleRaf();
  }

  /** Schedule tool status dot update (spinner after stop_reason=tool_use). */
  scheduleToolStatusFlush(tabId: string): void {
    this._toolStatusQueue.add(tabId);
    this.scheduleRaf();
  }

  /** Queue a tool result for deferred DOM update. */
  scheduleToolResultFlush(tabId: string, result: ToolResultDeferred): void {
    let list = this._toolResultQueue.get(tabId);
    if (!list) {
      list = [];
      this._toolResultQueue.set(tabId, list);
    }
    list.push(result);
    this.scheduleRaf();
  }

  /** Force immediate content render (on message_stop). Always renders. */
  flushContent(tab: UITab): void {
    const d = _dirty.get(tab.id);
    if (d) d.content = false;
    if (!tab.streamingState || !tab.currentTurnEl) return;
    const h = hash(tab.streamingState.textContent);
    _lastContentHash.set(tab, h);
    _lastContentRenderTime.set(tab, performance.now());
    renderContent(tab.compContentRef, tab.currentTurnEl, tab.streamingState.textContent);
  }

  /** Force immediate final thinking render (on message_stop). */
  flushThinking(tab: UITab): void {
    const d = _dirty.get(tab.id);
    if (d) d.thinking = false;
    const thinkingBody = tab.turnSlots?.thinkingBodyEl ?? null;
    if (thinkingBody && tab.streamingState?.thinkingContent) {
      renderThinking(tab.currentTurnEl!, thinkingBody, tab.streamingState.thinkingContent);
    }
  }

  /** Cancel all pending flushes for a tab. */
  cancelAll(tabId: string): void {
    _dirty.delete(tabId);
    this._toolResultQueue.delete(tabId);
    this._toolCallQueue.delete(tabId);
    this._toolStatusQueue.delete(tabId);
  }

  // ── Internal ──

  private scheduleRaf(): void {
    if (!this.rafId) {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        this.drain();
      });
    }
  }

  private drain(): void {
    const deadline = performance.now() + MAX_FLUSH_MS;
    let hasMore = false;

    // Phase 1: Tool status dots (spinner after stop_reason=tool_use)
    const statusTabs = [...this._toolStatusQueue];
    this._toolStatusQueue.clear();
    for (const tabId of statusTabs) {
      if (performance.now() > deadline) { hasMore = true; break; }
      this.flushToolStatus(tabId);
    }

    // Phase 2: Tool call rendering (new rows from input_json_delta)
    if (!hasMore) {
      const toolCallTabs = [...this._toolCallQueue];
      this._toolCallQueue.clear();
      for (const tabId of toolCallTabs) {
        if (performance.now() > deadline) { hasMore = true; break; }
        this.flushToolCall(tabId);
      }
    }

    // Phase 3: Tool result DOM updates
    if (!hasMore) {
      const resultTabs = [...this._toolResultQueue.keys()];
      for (const tabId of resultTabs) {
        if (performance.now() > deadline) { hasMore = true; break; }
        this.flushToolResults(tabId);
      }
    }

    // Phase 4: Content + thinking renders
    if (!hasMore) {
      const dirtyIds = [..._dirty.keys()];
      for (const tabId of dirtyIds) {
        if (performance.now() > deadline) { hasMore = true; break; }
        this.flushContentAndThinking(tabId);
      }
    }

    // If more work remains, schedule another rAF
    if (hasMore) {
      this.scheduleRaf();
    }
  }

  private flushToolStatus(tabId: string): void {
    const tab = this.getTab(tabId);
    if (!tab || !tab.currentToolRowEl) return;
    const status = tab.currentToolRowEl.querySelector(".ui-tool-status");
    if (status) {
      status.innerHTML = `<span class="ui-status-running">${svgLoaderDeferred}</span>`;
    }
  }

  private flushToolCall(tabId: string): void {
    const tab = this.getTab(tabId);
    if (!tab || !tab.streamingState || !tab.currentTurnEl) return;
    const d = ensureDirty(tabId);
    if (!d.toolCall) return;
    d.toolCall = false;

    const chainEl = tab.turnSlots?.chainEl;
    if (!chainEl) return;

    const rowRef = { el: tab.currentToolRowEl };
    renderToolCallNow(
      chainEl,
      tab.streamingState.toolName,
      tab.streamingState.toolInput,
      rowRef
    );
    tab.currentToolRowEl = rowRef.el;
  }

  private flushToolResults(tabId: string): void {
    const list = this._toolResultQueue.get(tabId);
    if (!list || list.length === 0) return;
    this._toolResultQueue.delete(tabId);

    const tab = this.getTab(tabId);
    if (!tab || !tab.currentTurnEl) return;

    for (const result of list) {
      const row = tab.currentTurnEl.querySelector(
        `.ui-tool-row[data-tool-name="${CSS.escape(result.toolName)}"]`
      ) as HTMLElement | null;
      if (!row) continue;

      row.classList.remove("processing");
      row.classList.add(result.isError ? "error" : "success");

      // Update status icon
      const status = row.querySelector(".ui-tool-status");
      if (status) {
        if (result.isError) {
          status.innerHTML = `<span class="ui-status-error">${svgXCircleDeferred}</span>`;
        } else {
          status.innerHTML = `<span class="ui-status-done">${svgCheckCircleDeferred}</span>`;
        }
      }

      // Tool summary (file result)
      if (result.fileName && (result.numLines ?? 0) > 0) {
        const summary = tab.currentTurnEl!.createDiv({ cls: "ui-tool-summary" });
        summary.innerHTML = `<span class="ui-tool-summary-name">${escapeHtmlDeferred(result.fileName)}</span> <span class="ui-tool-summary-meta">${result.numLines} lines</span>`;
      }
    }
  }

  private flushContentAndThinking(tabId: string): void {
    const d = ensureDirty(tabId);
    const tab = this.getTab(tabId);
    if (!tab || !tab.streamingState || !tab.currentTurnEl) {
      d.content = false;
      d.thinking = false;
      return;
    }

    // Content rendering (throttled, adaptive)
    if (d.content && tab.streamingState.textContent) {
      const textLen = tab.streamingState.textContent.length;
      const minInterval = textLen > LARGE_CONTENT_THRESHOLD ? MIN_CONTENT_RENDER_LARGE_MS : MIN_CONTENT_RENDER_MS;
      const h = hash(tab.streamingState.textContent);
      const lastH = _lastContentHash.get(tab);
      const lastT = _lastContentRenderTime.get(tab) || 0;
      const now = performance.now();
      if (h !== lastH || now - lastT >= minInterval) {
        _lastContentHash.set(tab, h);
        _lastContentRenderTime.set(tab, now);
        d.content = false;
        renderContent(tab.compContentRef, tab.currentTurnEl, tab.streamingState.textContent);
      }
    }

    // Thinking rendering (always flush)
    if (d.thinking) {
      d.thinking = false;
      const thinkingBody = tab.turnSlots?.thinkingBodyEl ?? null;
      if (thinkingBody && tab.streamingState.thinkingContent) {
        renderThinking(tab.currentTurnEl, thinkingBody, tab.streamingState.thinkingContent);
      }
    }
  }
}

// ── Deferred tool result type ──

export interface ToolResultDeferred {
  toolName: string;
  isError: boolean;
  fileName?: string;
  numLines?: number;
}

// ── Inline copies to avoid circular imports ──

function escapeHtmlDeferred(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Inline SVG (minimal copies from ui-icons to avoid circular imports)
const svgXCircleDeferred = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
const svgCheckCircleDeferred = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
const svgLoaderDeferred = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ui-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
