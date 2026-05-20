// StatusBar.ts — Per-tab status bar with elapsed timer and Braille spinner

import type { UITab } from "./types";
import { renderStatusWord } from "./ui-components";

const spinChars = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'] as readonly string[];

const _lastTimeHtml = new WeakMap<UITab, string>();

export function startStatusTracking(tab: UITab): void {
  if (!tab.messageStartTime) tab.messageStartTime = Date.now();
  tab.currentOutputTokens = 0;
  tab.isThinking = false;
  // 1000ms timer: updates elapsed time + status word
  if (!tab.statusTimer) {
    updateStatusBar(tab);
    tab.statusTimer = window.setInterval(() => updateStatusBar(tab), 1000);
  }
  // 80ms timer: ONLY updates spinner textContent (no innerHTML, no layout)
  if (!tab.wordRotator) {
    tab.wordIndex = 0;
    renderStatusWord(tab.turnSlots?.statusEl ?? null, true);
    tab.wordRotator = window.setInterval(() => {
      const spinnerEl = tab.turnSlots?.statusEl?.querySelector('.ui-stream-status-spinner');
      if (spinnerEl) {
        spinnerEl.textContent = spinChars[tab.wordIndex % 8];
        tab.wordIndex++;
      }
    }, 80);
  }
}

export function updateStatusBar(tab: UITab): void {
  const statusEl = tab.turnSlots?.statusEl;
  if (!statusEl) return;
  const elapsed = Math.floor((Date.now() - tab.messageStartTime) / 1000);
  const word = tab.isThinking ? "Contemplating…" : "Generating…";
  const html = `<span class="ui-stream-status-spinner">${spinChars[tab.wordIndex % 8]}</span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s)</span>`;
  if (_lastTimeHtml.get(tab) === html) return;
  _lastTimeHtml.set(tab, html);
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
