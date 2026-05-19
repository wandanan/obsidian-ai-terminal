// TurnLifecycle.ts — AI turn result/error/exit handling and idle state reset

import type { UITab } from "./types";
import type { ResultEvent } from "./claude-types";
import {
  addSystemMessage,
  removeWaitingIndicator,
  finalizeAITurn,
  setThinkingScrollable,
} from "./ui-components";
import { clearStatusTracking } from "./StatusBar";

export interface TurnLifecycleDeps {
  getTab: (id: string) => UITab | undefined;
  updateSessionId: (tabId: string, sessionId: string) => void;
  setSendEnabled: (enabled: boolean) => void;
  updateSendBtnState: (tab: UITab) => void;
  removeConnectedSignal: () => void;
  drainMessageQueue: (tab: UITab) => void;
}

export class TurnLifecycle {
  constructor(private d: TurnLifecycleDeps) {}

  onResult(tabId: string, event: ResultEvent): void {
    const tab = this.d.getTab(tabId);
    if (!tab) return;

    if (event.session_id) {
      this.d.updateSessionId(tabId, event.session_id);
    }
    clearStatusTracking(tab);
    removeWaitingIndicator(tab.messagesEl);
    tab.turnCount++;
    tab.lastActivityAt = Date.now();
    tab.turnActive = true;
    tab.isProcessing = false;
    tab.deniedTools = [];
    if (event.is_error) {
      addSystemMessage(tab.messagesEl, `会话结束: ${event.subtype}`);
    }
    finalizeAITurn(tab.currentTurnEl);

    const MAX_TURNS = 15;
    const turnEls = tab.messagesEl.querySelectorAll('.ui-ai-turn');
    if (turnEls.length > MAX_TURNS) {
      for (let i = 0; i < turnEls.length - MAX_TURNS; i++) {
        turnEls[i].remove();
      }
    }
    setThinkingScrollable(tab.turnSlots?.thinkingBodyEl ?? null, true);
    const cost = event.total_cost_usd;
    if (cost > 0) {
      tab.lastCost = `$${cost.toFixed(4)} · ${event.duration_ms}ms`;
      addSystemMessage(tab.messagesEl, `完成 · ${tab.lastCost}`);
    }
    this.d.setSendEnabled(true);
    this.d.updateSendBtnState(tab);
    this.d.drainMessageQueue(tab);
  }

  onError(tabId: string, error: string): void {
    const tab = this.d.getTab(tabId);
    if (!tab) return;
    addSystemMessage(tab.messagesEl, `错误: ${error}`);
    this.d.drainMessageQueue(tab);
    this.resetToIdle(tab, "");
  }

  onExit(tabId: string, _code: number | null): void {
    const tab = this.d.getTab(tabId);
    if (!tab) return;
    clearStatusTracking(tab);
    this.d.removeConnectedSignal();
    tab.isProcessing = false;
    this.d.setSendEnabled(true);
    this.d.updateSendBtnState(tab);
  }

  resetToIdle(tab: UITab, message: string): void {
    clearStatusTracking(tab);
    tab.isProcessing = false;
    tab.deniedTools = [];
    finalizeAITurn(tab.currentTurnEl);
    tab.currentTurnEl = null;
    tab.compContentRef.el = null;
    tab.currentToolRowEl = null;
    tab.turnSlots = null;
    this.d.setSendEnabled(true);
    this.d.updateSendBtnState(tab);
    if (message) addSystemMessage(tab.messagesEl, message);
  }

  autoTitleFromFirstMessage(tab: UITab, text: string): void {
    if (tab.turnCount === 0) {
      tab.firstMessage = text.length > 30 ? text.substring(0, 30) + "…" : text;
      if (tab.title === "New Chat") {
        tab.title = tab.firstMessage;
        const labelEl = tab.tabBtnEl.querySelector(".ui-mode-tab-label") as HTMLElement;
        if (labelEl) labelEl.textContent = tab.title;
      }
    }
  }
}
