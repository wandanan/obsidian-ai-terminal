// StatusBar.ts — Per-tab status bar with elapsed timer
// The spinner is driven by CSS animation (ui-spin), not JS — zero main-thread cost.

import type { UITab } from "./types";
import { renderStatusWord } from "./ui-components";

const _lastHtml = new WeakMap<UITab, string>();

export function startStatusTracking(tab: UITab): void {
  if (!tab.messageStartTime) tab.messageStartTime = Date.now();
  tab.currentOutputTokens = 0;
  tab.isThinking = false;
  if (!tab.statusTimer) {
    updateStatusBar(tab);
    tab.statusTimer = window.setInterval(() => updateStatusBar(tab), 1000);
  }
  // Show the status word placeholder (spinner is pure CSS ring, no JS tick needed)
  renderStatusWord(tab.turnSlots?.statusEl ?? null, true);
}

export function updateStatusBar(tab: UITab): void {
  const statusEl = tab.turnSlots?.statusEl;
  if (!statusEl) return;
  const elapsed = Math.floor((Date.now() - tab.messageStartTime) / 1000);
  const word = tab.isThinking ? "Contemplating…" : "Generating…";
  const html = `<span class="ui-stream-status-spinner"></span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s)</span>`;
  // Skip innerHTML write when content unchanged (common during fast streaming)
  if (_lastHtml.get(tab) === html) return;
  _lastHtml.set(tab, html);
  statusEl.innerHTML = html;
}

export function clearStatusTracking(tab: UITab): void {
  if (tab.statusTimer) {
    clearInterval(tab.statusTimer);
    tab.statusTimer = null;
  }
  if (tab.wordRotator) {
    clearInterval(tab.wordRotator);
    tab.wordRotator = null;
  }
}
