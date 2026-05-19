// RenderScheduler.ts — rAF-batched render flush for text and thinking content

import type { UITab } from "./types";
import { renderContent, renderThinking } from "./ui-components";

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
          if (tab.streamingState.textContent) {
            renderContent(tab.compContentRef, tab.currentTurnEl, tab.streamingState.textContent);
          }
          const thinkingBody = tab.turnSlots?.thinkingBodyEl ?? null;
          if (thinkingBody && tab.streamingState.thinkingContent) {
            renderThinking(tab.currentTurnEl, thinkingBody, tab.streamingState.thinkingContent);
          }
        }
      });
    }
  }

  /** Force an immediate content render (used on message_stop). */
  flushContent(tab: UITab): void {
    this.pending.delete(tab.id);
    if (!tab.streamingState || !tab.currentTurnEl) return;
    renderContent(tab.compContentRef, tab.currentTurnEl, tab.streamingState.textContent);
  }

  /** Remove a tab from the pending flush set. */
  cancelFlush(tabId: string): void {
    this.pending.delete(tabId);
  }
}
