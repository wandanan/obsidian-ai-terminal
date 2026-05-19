// StatusBar.ts — Per-tab status bar with elapsed timer and character spinner

import type { UITab } from "./types";
import { renderStatusWord } from "./ui-components";

const spinChars = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'] as readonly string[];

export function startStatusTracking(tab: UITab): void {
  if (!tab.messageStartTime) tab.messageStartTime = Date.now();
  tab.currentOutputTokens = 0;
  tab.isThinking = false;
  if (!tab.statusTimer) {
    tab.statusTimer = window.setInterval(() => updateStatusBar(tab), 1000);
  }
  if (!tab.wordRotator) {
    tab.wordIndex = 0;
    renderStatusWord(tab.turnSlots?.statusEl ?? null, true);
    tab.wordRotator = window.setInterval(() => {
      tab.wordIndex = (tab.wordIndex + 1) % 8;
      updateStatusBar(tab);
    }, 80);
  }
}

export function updateStatusBar(tab: UITab): void {
  const statusEl = tab.turnSlots?.statusEl;
  if (!statusEl) return;
  const elapsed = Math.floor((Date.now() - tab.messageStartTime) / 1000);
  const word = tab.isThinking ? "Contemplating…" : "Generating…";
  const spinChar = spinChars[tab.wordIndex % 8];
  statusEl.innerHTML = `<span class="ui-stream-status-spinner">${spinChar}</span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s)</span>`;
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
