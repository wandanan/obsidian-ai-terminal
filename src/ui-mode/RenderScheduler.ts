// RenderScheduler.ts — rAF-batched render flush for text and thinking content

import type { UITab } from "./types";
import { renderContent, renderThinking } from "./ui-components";

/** djb2 string hash — fast, non-cryptographic */
function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (h * 33) ^ s.charCodeAt(i);
  }
  return h >>> 0;
}

const MIN_RENDER_INTERVAL = 50; // ms between full content re-renders

const _lastHash = new WeakMap<UITab, number>();
const _lastRenderTime = new WeakMap<UITab, number>();

export class RenderScheduler {
  private rafId = 0;
  private pending = new Set<string>();
  private getTab: (id: string) => UITab | undefined;

  constructor(getTab: (id: string) => UITab | undefined) {
    this.getTab = getTab;
  }

  /** Schedule text+thinking render flush for the given tab (rAF-throttled). */
  scheduleFlush(tabId: string): void {
    this.pending.add(tabId);
    if (!this.rafId) {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        const ids = [...this.pending];
        this.pending.clear();
        for (const id of ids) {
          const tab = this.getTab(id);
          if (!tab || !tab.streamingState || !tab.currentTurnEl) continue;
          // Text content: skip re-render if content unchanged within MIN_RENDER_INTERVAL
          if (tab.streamingState.textContent) {
            const h = hash(tab.streamingState.textContent);
            const lastH = _lastHash.get(tab);
            const lastT = _lastRenderTime.get(tab) || 0;
            const now = performance.now();
            if (h !== lastH || now - lastT >= MIN_RENDER_INTERVAL) {
              _lastHash.set(tab, h);
              _lastRenderTime.set(tab, now);
              renderContent(tab.compContentRef, tab.currentTurnEl, tab.streamingState.textContent);
            }
          }
          // Thinking content: always flush (lightweight compared to markdown)
          const thinkingBody = tab.turnSlots?.thinkingBodyEl ?? null;
          if (thinkingBody && tab.streamingState.thinkingContent) {
            renderThinking(tab.currentTurnEl, thinkingBody, tab.streamingState.thinkingContent);
          }
        }
      });
    }
  }

  /** Force an immediate content render (used on message_stop). Always renders. */
  flushContent(tab: UITab): void {
    this.pending.delete(tab.id);
    if (!tab.streamingState || !tab.currentTurnEl) return;
    const h = hash(tab.streamingState.textContent);
    _lastHash.set(tab, h);
    _lastRenderTime.set(tab, performance.now());
    renderContent(tab.compContentRef, tab.currentTurnEl, tab.streamingState.textContent);
  }

  /** Remove a tab from the pending flush set. */
  cancelFlush(tabId: string): void {
    this.pending.delete(tabId);
  }
}
