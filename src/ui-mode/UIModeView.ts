// UIModeView.ts — Multi-Tab Chat View
// Each tab has an independent ClaudeSDKProvider, message history, and UI state.
// Tab state is preserved across view transitions (UI ↔ CLI) via SessionRegistry.

import { ItemView, WorkspaceLeaf } from "obsidian";
import { isPermissionError } from "../utils";
import { ClaudeSDKProvider } from "./ClaudeSDKProvider";
import type {
  StreamEvent,
  AssistantEvent,
  ResultEvent,
  SystemInitEvent,
  ToolResultEvent,
  DeniedToolCall,
} from "./claude-types";
import { loadStyles } from "./ui-styles";
import {
  addUserMessage,
  addSystemMessage,
  startAITurn,
  renderThinking,
  renderToolCall,
  renderContent,
  finalizeAITurn,
  showWaitingIndicator,
  removeWaitingIndicator,
  scrollToBottom,
  renderApprovalCard,
  createApprovalButtons,
  setCardStatus,
  disableApprovalButtons,
  svgLoader,
  svgCheckCircle,
  svgXCircle,
  svgRefreshCw,
  summarizeToolInputCompact,
} from "./ui-components";
import { escapeHtml } from "./ui-markdown";
import { SessionRegistry } from "../core/session-registry";
import type { UISessionEntry } from "../core/session-registry";

export const UI_MODE_VIEW_TYPE = "ai-terminal-ui-mode";

// ── Module-level message store (survives view recreation) ──

interface SavedTabContent {
  messagesHtml: string;
  inputValue: string;
}

const savedTabsContent = new Map<string, SavedTabContent>();

// ── Interfaces ──

interface UIModeOptions {
  toolName: string;
  cwd: string;
  pluginDir: string;
  onSwitchToTerminal: () => void;
  registry: SessionRegistry;
}

interface StreamingState {
  textContent: string;
  thinkingContent: string;
  currentBlockIndex: number;
  currentBlockType: "text" | "thinking" | "tool_use" | null;
  toolName: string;
  toolInput: string;
}

interface UITab {
  id: string;
  cwd: string;
  client: ClaudeSDKProvider;

  // DOM
  containerEl: HTMLDivElement;
  messagesEl: HTMLDivElement;
  inputEl: HTMLTextAreaElement;
  sendBtn: HTMLButtonElement;
  headerStatusEl: HTMLElement;

  // Streaming state
  streamingState: StreamingState | null;
  turnCount: number;
  isProcessing: boolean;
  turnActive: boolean;
  deniedTools: DeniedToolCall[];

  // Component references
  currentTurnEl: HTMLElement | null;
  compThinkingRef: { el: HTMLElement | null };
  compToolsRef: { el: HTMLElement | null };
  compContentRef: { el: HTMLElement | null };
  currentToolRowRef: { el: HTMLElement | null };

  // Status bar
  messageStartTime: number;
  statusTimer: number | null;
  wordRotator: number | null;
  currentOutputTokens: number;
  isThinking: boolean;
  statusBarEl: HTMLElement | null;
  wordIndex: number;

  // Tab UI
  tabBtnEl: HTMLDivElement;
  closeBtnEl: HTMLButtonElement;
}

// ── Tab Bar CSS (injected once) ──

const TAB_BAR_CSS = `
.ai-terminal-ui-mode .ui-mode-tab-bar {
  display: flex;
  align-items: center;
  background: var(--background-secondary);
  border-bottom: 1px solid var(--background-modifier-border);
  padding: 0 4px;
  min-height: 34px;
  gap: 2px;
  flex-shrink: 0;
}
.ai-terminal-ui-mode .ui-mode-tab-buttons {
  display: flex;
  gap: 1px;
  flex: 1;
  overflow-x: auto;
  align-items: stretch;
}
.ai-terminal-ui-mode .ui-mode-tab-buttons::-webkit-scrollbar {
  height: 0;
}
.ai-terminal-ui-mode .ui-mode-tab-actions {
  display: flex;
  gap: 3px;
  flex-shrink: 0;
  align-items: center;
}
.ai-terminal-ui-mode .ui-mode-tab-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
  color: var(--text-muted);
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 6px 6px 0 0;
  transition: all 0.12s ease;
  white-space: nowrap;
  user-select: none;
  position: relative;
  background: transparent;
}
.ai-terminal-ui-mode .ui-mode-tab-btn:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}
.ai-terminal-ui-mode .ui-mode-tab-btn.active {
  background: var(--background-primary);
  color: var(--text-normal);
  border-color: var(--background-modifier-border);
}
.ai-terminal-ui-mode .ui-mode-tab-btn-notify::after {
  content: '';
  position: absolute;
  top: 4px;
  right: 4px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-warning, #d4a017);
}
.ai-terminal-ui-mode .ui-mode-tab-label {
  font-size: 12px;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ai-terminal-ui-mode .ui-mode-tab-close {
  padding: 0 2px;
  font-size: 14px;
  line-height: 1;
  border: none;
  background: transparent;
  color: var(--text-faint);
  cursor: pointer;
  border-radius: 3px;
  margin-left: 2px;
  opacity: 0;
  transition: opacity 0.12s ease;
}
.ai-terminal-ui-mode .ui-mode-tab-btn:hover .ui-mode-tab-close {
  opacity: 1;
}
.ai-terminal-ui-mode .ui-mode-tab-close:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}
.ai-terminal-ui-mode .ui-mode-tab-add,
.ai-terminal-ui-mode .ui-mode-tab-cwd {
  padding: 2px 8px;
  font-size: 13px;
  line-height: 1.4;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-tab-add:hover,
.ai-terminal-ui-mode .ui-mode-tab-cwd:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
  border-color: var(--background-modifier-border);
}
.ai-terminal-ui-mode .ui-mode-surface {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  position: relative;
}
.ai-terminal-ui-mode .ui-mode-tab-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
`;

// ── UIModeView ──

export class UIModeView extends ItemView {
  private options: UIModeOptions;
  private registry: SessionRegistry;
  private tabs: UITab[] = [];
  private activeTabId: string | null = null;
  private tabCounter = 0;

  // DOM
  private tabBarEl!: HTMLDivElement;
  private tabButtonsContainer!: HTMLDivElement;
  private surfaceEl!: HTMLDivElement;

  // Word rotator lists (shared across tabs)
  private _outputWords = [
    "Photosynthesizing…", "Synthesizing…", "Computing…",
    "Reasoning…", "Analyzing…", "Processing…", "Brainstorming…",
  ];
  private _thinkingWords = [
    "Contemplating…", "Pondering…", "Reflecting…",
    "Ruminating…", "Cogitating…", "Deliberating…", "Meditating…",
  ];

  constructor(leaf: WorkspaceLeaf, options: UIModeOptions) {
    super(leaf);
    this.options = options;
    this.registry = options.registry;
  }

  getViewType(): string { return UI_MODE_VIEW_TYPE; }
  getDisplayText(): string { return `AI Chat (${this.options.toolName})`; }
  getIcon(): string { return "bot"; }

  // ─── Lifecycle ───

  async onOpen(): Promise<void> {
    const doc = this.contentEl.ownerDocument || document;
    loadStyles(doc);

    // Inject tab bar styles once
    if (!doc.getElementById("ai-terminal-ui-tab-styles")) {
      const style = doc.createElement("style");
      style.id = "ai-terminal-ui-tab-styles";
      style.textContent = TAB_BAR_CSS;
      doc.head.appendChild(style);
    }

    this.contentEl.empty();
    this.contentEl.addClass("ai-terminal-ui-mode");

    this.renderTabBar();
    this.surfaceEl = this.contentEl.createDiv({ cls: "ui-mode-surface" });

    // Check registry for detach-and-reattach scenarios (e.g., CLI → UI switch)
    const uiMetas = this.registry.list("ui");
    let reattachedCount = 0;
    for (const meta of uiMetas) {
      const entry = this.registry.getEntry<UISessionEntry>(meta.id);
      if (entry) {
        this.reattachUITab(entry);
        reattachedCount++;
      }
    }

    // Sync tabCounter past any reattached tab IDs
    for (const tab of this.tabs) {
      const num = parseInt(tab.id.replace("ui-tab-", ""), 10);
      if (!isNaN(num) && num >= this.tabCounter) {
        this.tabCounter = num + 1;
      }
    }

    // No existing sessions: create default tab
    if (this.tabs.length === 0) {
      this.addUITab(this.options.cwd);
    }
  }

  async onClose(): Promise<void> {
    for (const tab of this.tabs) {
      // Save DOM content for reattach
      savedTabsContent.set(tab.id, {
        messagesHtml: tab.messagesEl.innerHTML,
        inputValue: tab.inputEl.value,
      });

      // Detach client (nulls callbacks, preserves runLoop)
      tab.client.detach();

      // Detach from registry (marks entry as detached, session keeps running)
      this.registry.detach(tab.id);

      // Remove DOM
      this.cleanupTabDOM(tab);
    }
    this.tabs = [];
    this.activeTabId = null;
  }

  // ─── Tab Bar Rendering ───

  private renderTabBar(): void {
    this.tabBarEl = this.contentEl.createDiv({ cls: "ui-mode-tab-bar" });
    this.tabButtonsContainer = this.tabBarEl.createDiv({ cls: "ui-mode-tab-buttons" });

    const actions = this.tabBarEl.createDiv({ cls: "ui-mode-tab-actions" });

    const addBtn = actions.createEl("button", { text: "+", cls: "ui-mode-tab-add" });
    addBtn.addEventListener("click", () => this.addUITab(this.options.cwd));

    const cwdBtn = actions.createEl("button", { text: "cwd", cls: "ui-mode-tab-cwd" });
    cwdBtn.addEventListener("click", () => {
      const tab = this.getActiveTab();
      if (tab) {
        const newCwd = prompt("New working directory:", tab.cwd);
        if (newCwd && newCwd.trim()) {
          this.restartUITab(tab.id, newCwd.trim());
        }
      }
    });

    const toggleBtn = actions.createEl("button", { text: "CLI", cls: "ui-mode-toggle" });
    toggleBtn.addEventListener("click", () => this.options.onSwitchToTerminal());
  }

  private renderTabButton(id: string): { tabBtnEl: HTMLDivElement; closeBtnEl: HTMLButtonElement } {
    const tabBtnEl = this.tabButtonsContainer.createDiv({ cls: "ui-mode-tab-btn" });
    const label = tabBtnEl.createSpan({ cls: "ui-mode-tab-label", text: this.getTabLabel(id) });
    const closeBtnEl = tabBtnEl.createEl("button", { cls: "ui-mode-tab-close", text: "×" });

    tabBtnEl.addEventListener("click", () => this.switchToUITab(id));
    closeBtnEl.addEventListener("click", (e) => {
      e.stopPropagation();
      this.closeUITab(id);
    });

    return { tabBtnEl, closeBtnEl };
  }

  private getTabLabel(id: string): string {
    // Find tab by id and use cwd-derived label, fall back to id
    const tab = this.tabs.find(t => t.id === id);
    if (tab) {
      const parts = tab.cwd.split(/[/\\]/).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
    // Strip prefix for readability: "ui-tab-1" → "1"
    const num = id.replace("ui-tab-", "");
    return `Chat ${num}`;
  }

  // ─── Tab DOM Building ───

  private buildTab(id: string, cwd: string, client: ClaudeSDKProvider): UITab {
    const containerEl = this.surfaceEl.createDiv({ cls: "ui-mode-tab-container" });
    containerEl.style.display = "none";

    // Header
    const header = containerEl.createDiv({ cls: "ui-mode-header" });
    const titleGroup = header.createDiv({ cls: "ui-mode-header-left" });
    titleGroup.createEl("span", { text: this.options.toolName, cls: "ui-mode-title" });
    const headerStatusEl = titleGroup.createEl("span", { cls: "ui-mode-status", text: "connecting" });

    // Messages container
    const messagesEl = containerEl.createDiv({ cls: "ui-mode-messages" });

    // Input area
    const inputContainer = containerEl.createDiv({ cls: "ui-mode-input-container" });

    const inputEl = inputContainer.createEl("textarea", {
      cls: "ui-mode-input",
      placeholder: `发送消息给 ${this.options.toolName}...`,
    });
    inputEl.addEventListener("input", () => {
      inputEl.style.height = "auto";
      inputEl.style.height = Math.min(200, inputEl.scrollHeight) + "px";
    });
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.sendMessage();
      }
    });

    const actions = inputContainer.createDiv({ cls: "ui-mode-actions" });
    const shortcuts = actions.createDiv({ cls: "ui-mode-shortcuts" });
    ["/compact", "/clear", "/model"].forEach((cmd) => {
      const btn = shortcuts.createEl("button", { text: cmd, cls: "ui-mode-shortcut-btn" });
      btn.addEventListener("click", () => { inputEl.value = cmd + " "; inputEl.focus(); });
    });
    const sendBtn = actions.createEl("button", { text: "发送", cls: "ui-mode-send-btn" });
    sendBtn.addEventListener("click", () => this.sendMessage());
    sendBtn.disabled = true;

    // Tab button
    const { tabBtnEl, closeBtnEl } = this.renderTabButton(id);

    return {
      id,
      cwd,
      client,
      containerEl,
      messagesEl,
      inputEl,
      sendBtn,
      headerStatusEl,
      streamingState: null,
      turnCount: 0,
      isProcessing: false,
      turnActive: false,
      deniedTools: [],
      currentTurnEl: null,
      compThinkingRef: { el: null },
      compToolsRef: { el: null },
      compContentRef: { el: null },
      currentToolRowRef: { el: null },
      messageStartTime: 0,
      statusTimer: null,
      wordRotator: null,
      currentOutputTokens: 0,
      isThinking: false,
      statusBarEl: null,
      wordIndex: 0,
      tabBtnEl,
      closeBtnEl,
    };
  }

  // ─── Tab Management ───

  addUITab(cwd: string): string {
    const id = `ui-tab-${++this.tabCounter}`;

    // Ensure clean message store
    savedTabsContent.delete(id);

    // Create callbacks and register with SessionRegistry
    const callbacks = this.createTabCallbacks(id);
    const entry = this.registry.createUI(id, cwd, this.options.pluginDir, callbacks);

    // Build DOM
    const tab = this.buildTab(id, cwd, entry.client);
    this.tabs.push(tab);
    this.switchToUITab(id);

    // Start the SDK session
    addSystemMessage(tab.messagesEl, "正在启动...");
    entry.client.start();

    return id;
  }

  private reattachUITab(entry: UISessionEntry): string {
    const id = entry.id;
    const cwd = entry.cwd;

    // Create fresh callbacks and reattach
    const callbacks = this.createTabCallbacks(id);
    entry.client.reattach(callbacks);

    // Build DOM
    const tab = this.buildTab(id, cwd, entry.client);

    // Restore saved content (messages + input)
    const saved = savedTabsContent.get(id);
    if (saved) {
      tab.messagesEl.innerHTML = saved.messagesHtml;
      tab.inputEl.value = saved.inputValue;
      // Re-scroll
      scrollToBottom(tab.messagesEl);
    } else {
      addSystemMessage(tab.messagesEl, "会话已恢复");
    }

    // Already connected session — enable send button and update status
    tab.sendBtn.disabled = false;
    tab.headerStatusEl.textContent = "connected";
    tab.headerStatusEl.addClass("ui-status-connected");

    this.tabs.push(tab);
    this.switchToUITab(id);

    return id;
  }

  private switchToUITab(id: string): void {
    for (const t of this.tabs) {
      t.containerEl.style.display = "none";
      t.tabBtnEl.removeClass("active");
    }
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;

    this.activeTabId = id;
    tab.containerEl.style.display = "flex";
    tab.tabBtnEl.addClass("active");
    tab.tabBtnEl.removeClass("ui-mode-tab-btn-notify");
    tab.inputEl?.focus();
  }

  closeUITab(id: string): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;

    const tab = this.tabs[idx];

    // Permanently dispose the SDK session and remove saved content
    this.registry.dispose(id);
    savedTabsContent.delete(id);

    // Remove DOM
    tab.containerEl.remove();
    tab.tabBtnEl.remove();
    this.tabs.splice(idx, 1);

    // If the closed tab was active, switch to neighbor
    if (this.activeTabId === id) {
      if (this.tabs.length > 0) {
        const targetIdx = Math.min(idx, this.tabs.length - 1);
        this.switchToUITab(this.tabs[targetIdx].id);
      } else {
        this.activeTabId = null;
        this.addUITab(this.options.cwd);
      }
    }
  }

  private getActiveTab(): UITab | undefined {
    return this.tabs.find((t) => t.id === this.activeTabId);
  }

  private getTab(tabId: string): UITab | undefined {
    return this.tabs.find((t) => t.id === tabId);
  }

  private cleanupTabDOM(tab: UITab): void {
    tab.containerEl.remove();
    tab.tabBtnEl.remove();
  }

  private restartUITab(id: string, newCwd: string): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;

    const oldTab = this.tabs[idx];
    const wasActive = this.activeTabId === id;

    // Clean up saved content
    savedTabsContent.delete(id);

    // Dispose old SDK session
    this.registry.dispose(id);

    // Remove old DOM
    oldTab.containerEl.remove();
    oldTab.tabBtnEl.remove();

    // Create new SDK session with new cwd
    const callbacks = this.createTabCallbacks(id);
    const entry = this.registry.createUI(id, newCwd, this.options.pluginDir, callbacks);

    // Build new DOM
    const newTab = this.buildTab(id, newCwd, entry.client);
    this.tabs[idx] = newTab;

    if (wasActive) {
      this.switchToUITab(id);
    }

    addSystemMessage(newTab.messagesEl, `工作目录已更改为: ${newCwd}`);
    entry.client.start();
  }

  // ─── Callback Factory ───

  private createTabCallbacks(tabId: string) {
    return {
      onInit: (e: SystemInitEvent) => this.onTabInit(tabId, e),
      onStreamEvent: (e: StreamEvent) => this.onTabStreamEvent(tabId, e),
      onAssistant: (e: AssistantEvent) => this.onTabAssistant(tabId, e),
      onToolResult: (e: ToolResultEvent) => this.onTabToolResult(tabId, e),
      onPermissionDenied: (tools: DeniedToolCall[]) => this.onTabPermissionDenied(tabId, tools),
      onResult: (e: ResultEvent) => this.onTabResult(tabId, e),
      onError: (err: string) => this.onTabError(tabId, err),
      onExit: (code: number | null) => this.onTabExit(tabId, code),
    };
  }

  // ─── Send ───

  private sendMessage(): void {
    const tab = this.getActiveTab();
    if (!tab) return;

    const text = tab.inputEl.value.trim();
    if (!text || tab.isProcessing) return;

    addUserMessage(tab.messagesEl, text);
    tab.inputEl.value = "";
    tab.inputEl.style.height = "auto";
    tab.isProcessing = true;
    tab.turnActive = false;
    tab.deniedTools = [];
    tab.sendBtn.disabled = true;
    showWaitingIndicator(tab.messagesEl);
    tab.client.sendMessage(text);
  }

  // ─── Status Bar (per-tab) ───

  private startStatusTracking(tab: UITab): void {
    this.clearStatusTracking(tab);
    tab.messageStartTime = Date.now();
    tab.currentOutputTokens = 0;
    tab.isThinking = false;
    tab.wordIndex = 0;
    if (tab.currentTurnEl) {
      tab.statusBarEl = tab.currentTurnEl.createDiv({ cls: "ui-stream-status" });
      this.updateStatusBar(tab);
    }
    tab.statusTimer = window.setInterval(() => this.updateStatusBar(tab), 1000);
    tab.wordRotator = window.setInterval(() => {
      const list = tab.isThinking ? this._thinkingWords : this._outputWords;
      tab.wordIndex = (tab.wordIndex + 1) % list.length;
      this.updateStatusBar(tab);
    }, 2500);
  }

  private updateStatusBar(tab: UITab): void {
    if (!tab.statusBarEl) return;
    const elapsed = Math.floor((Date.now() - tab.messageStartTime) / 1000);
    const list = tab.isThinking ? this._thinkingWords : this._outputWords;
    const word = list[tab.wordIndex % list.length];
    const tokensStr =
      tab.currentOutputTokens > 0 ? ` · ↓ ${tab.currentOutputTokens} tokens` : "";
    tab.statusBarEl.innerHTML = `<span class="ui-stream-status-spinner">${svgLoader()}</span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s${tokensStr})</span>`;
  }

  private clearStatusTracking(tab: UITab): void {
    if (tab.statusTimer) {
      clearInterval(tab.statusTimer);
      tab.statusTimer = null;
    }
    if (tab.wordRotator) {
      clearInterval(tab.wordRotator);
      tab.wordRotator = null;
    }
    if (tab.statusBarEl) {
      tab.statusBarEl.remove();
      tab.statusBarEl = null;
    }
  }

  // ─── Tab Callbacks: Init ───

  private onTabInit(tabId: string, event: SystemInitEvent): void {
    const tab = this.getTab(tabId);
    if (!tab) return;

    tab.headerStatusEl.textContent = "connected";
    tab.headerStatusEl.addClass("ui-status-connected");
    tab.sendBtn.disabled = false;
    if (tab.turnCount === 0) {
      addSystemMessage(
        tab.messagesEl,
        `${this.options.toolName} 已就绪。模型: ${event.model}。输入消息开始对话。`,
      );
    }
  }

  // ─── Tab Callbacks: Stream Event ───

  private onTabStreamEvent(tabId: string, event: StreamEvent): void {
    const tab = this.getTab(tabId);
    if (!tab) return;

    const e = event.event;
    switch (e.type) {
      case "message_start": {
        removeWaitingIndicator(tab.messagesEl);
        tab.streamingState = {
          textContent: "",
          thinkingContent: "",
          currentBlockIndex: -1,
          currentBlockType: null,
          toolName: "",
          toolInput: "",
        };
        if (!tab.turnActive) {
          tab.turnActive = true;
          tab.currentTurnEl = startAITurn(tab.messagesEl, this.options.toolName);
          tab.compThinkingRef.el = null;
          tab.compToolsRef.el = null;
          tab.compContentRef.el = null;
          tab.currentToolRowRef.el = null;
        } else {
          // agentic loop: new turn within same turn group
          tab.currentToolRowRef.el = null;
          tab.currentTurnEl
            ?.querySelectorAll(".ui-tool-status-running")
            .forEach((el) => el.remove());
        }
        this.startStatusTracking(tab);
        break;
      }
      case "content_block_start": {
        if (!tab.streamingState) break;
        tab.streamingState.currentBlockIndex = e.index;
        const block = e.content_block;
        if ("type" in block) {
          tab.streamingState.currentBlockType =
            block.type as StreamingState["currentBlockType"];
          if (block.type === "tool_use") {
            tab.streamingState.toolName = (block as { name: string }).name;
            tab.streamingState.toolInput = "";
          }
        }
        break;
      }
      case "content_block_delta": {
        if (!tab.streamingState) break;
        if (!tab.statusBarEl) this.startStatusTracking(tab);
        const delta = e.delta;
        if ("type" in delta) {
          if (delta.type === "text_delta") {
            tab.streamingState.textContent += delta.text;
            renderContent(
              tab.compContentRef,
              tab.currentTurnEl!,
              tab.streamingState.textContent,
            );
            tab.isThinking = false;
            this.updateStatusBar(tab);
            scrollToBottom(tab.messagesEl);
          } else if (delta.type === "thinking_delta") {
            tab.streamingState.thinkingContent += delta.thinking;
            renderThinking(
              tab.currentTurnEl!,
              tab.compThinkingRef,
              tab.streamingState.thinkingContent,
            );
            tab.isThinking = true;
            this.updateStatusBar(tab);
            scrollToBottom(tab.messagesEl);
          } else if (delta.type === "input_json_delta") {
            tab.streamingState.toolInput += delta.partial_json;
            renderToolCall(
              tab.currentTurnEl!,
              tab.compToolsRef,
              tab.streamingState.toolName,
              tab.streamingState.toolInput,
              tab.currentToolRowRef,
            );
            scrollToBottom(tab.messagesEl);
          }
        }
        break;
      }
      case "content_block_stop": {
        break;
      }
      case "message_delta": {
        const msgDelta = e as unknown as {
          delta: { stop_reason: string };
          usage: Record<string, unknown>;
        };
        if (msgDelta.delta && "stop_reason" in msgDelta.delta) {
          const stopReason = msgDelta.delta.stop_reason;
          if (stopReason === "tool_use" && tab.currentToolRowRef.el) {
            const status = tab.currentToolRowRef.el.querySelector(".ui-tool-status");
            if (status)
              status.innerHTML = `<span class="ui-status-running">${svgLoader()}</span>`;
            scrollToBottom(tab.messagesEl);
          }
        }
        if (
          msgDelta.usage &&
          typeof msgDelta.usage.output_tokens === "number"
        ) {
          tab.currentOutputTokens = msgDelta.usage.output_tokens;
          this.updateStatusBar(tab);
        }
        break;
      }
      case "message_stop": {
        tab.currentTurnEl
          ?.querySelectorAll(".ui-status-running")
          .forEach((el) => el.remove());
        tab.streamingState = null;
        this.clearStatusTracking(tab);
        break;
      }
    }
  }

  private onTabAssistant(_tabId: string, _event: AssistantEvent): void {
    // Reserved for future use
  }

  // ─── Tab Callbacks: Tool Result ───

  private onTabToolResult(tabId: string, event: ToolResultEvent): void {
    const tab = this.getTab(tabId);
    if (!tab || !tab.currentTurnEl) return;

    for (const item of event.message.content) {
      if (item.type === "tool_result") {
        if (item.is_error && isPermissionError(item.content)) continue;

        if (tab.currentToolRowRef.el) {
          const status = tab.currentToolRowRef.el.querySelector(".ui-tool-status");
          if (status) {
            if (item.is_error) {
              status.innerHTML = `<span class="ui-status-error">${svgXCircle()}</span>`;
            } else {
              status.innerHTML = `<span class="ui-status-done">${svgCheckCircle()}</span>`;
            }
          }
        }

        const fileResult = (
          event as unknown as {
            tool_use_result?: {
              file?: { filePath: string; numLines: number };
            };
          }
        ).tool_use_result?.file;
        if (fileResult && tab.compToolsRef.el) {
          const fileName = fileResult.filePath.split(/[/\\]/).pop() || fileResult.filePath;
          const summary = tab.compToolsRef.el.createDiv({ cls: "ui-tool-summary" });
          summary.innerHTML = `<span class="ui-tool-summary-name">${escapeHtml(fileName)}</span> <span class="ui-tool-summary-meta">${fileResult.numLines} lines</span>`;
        }
      }
    }
    scrollToBottom(tab.messagesEl);
  }

  // ─── Tab Callbacks: Permission Denied ───

  private onTabPermissionDenied(tabId: string, deniedTools: DeniedToolCall[]): void {
    const tab = this.getTab(tabId);
    if (!tab) return;

    tab.deniedTools.push(...deniedTools);
    for (const tool of deniedTools) {
      const parent = tab.currentTurnEl || tab.messagesEl;
      renderApprovalCard(parent, tool, {
        onApprove: (t, c) => this.handleTabApprove(tab, t, c),
        onReject: (t, c) => this.handleTabReject(tab, t, c),
        onSupplement: (t, c) => this.handleTabSupplement(tab, t, c),
      });
    }
    scrollToBottom(tab.messagesEl);

    // If this tab is background (not active), show notification dot
    if (tab.id !== this.activeTabId) {
      tab.tabBtnEl.addClass("ui-mode-tab-btn-notify");
    }
  }

  private handleTabApprove(tab: UITab, tool: DeniedToolCall, card: HTMLElement): void {
    if (tab.client.hasPendingApproval()) {
      card.addClass("ui-approval-approved");
      setCardStatus(card, "已允许，继续执行...");
      disableApprovalButtons(card);
      tab.messagesEl
        .querySelectorAll(
          ".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)",
        )
        .forEach((el) => {
          el.addClass("ui-approval-approved");
          setCardStatus(el as HTMLElement, "已包含在审批中");
          disableApprovalButtons(el as HTMLElement);
        });
      tab.client.resolvePermission(true);
    }
  }

  private handleTabReject(tab: UITab, tool: DeniedToolCall, card: HTMLElement): void {
    card.addClass("ui-approval-rejected");
    setCardStatus(card, "已拒绝");
    disableApprovalButtons(card);
    tab.deniedTools = tab.deniedTools.filter((t) => t.toolUseId !== tool.toolUseId);
    if (tab.client.hasPendingApproval()) {
      tab.client.resolvePermission(false);
    }
    if (tab.deniedTools.length === 0) {
      this.resetTabToIdle(tab, "所有工具请求已拒绝。");
    }
  }

  private handleTabSupplement(tab: UITab, tool: DeniedToolCall, card: HTMLElement): void {
    const actionsEl = card.querySelector(".ui-approval-actions") as HTMLElement;
    if (!actionsEl) return;

    actionsEl.empty();
    const wrapper = actionsEl.createDiv({ cls: "ui-supplement-wrapper" });
    const input = wrapper.createEl("textarea", {
      cls: "ui-supplement-input",
      placeholder: "添加补充指令...",
    });
    const btnRow = wrapper.createDiv({ cls: "ui-supplement-btn-row" });
    const confirmBtn = btnRow.createEl("button", {
      cls: "ui-approval-btn ui-approval-approve",
      text: "确认发送",
    });
    const cancelBtn = btnRow.createEl("button", {
      cls: "ui-approval-btn ui-approval-reject",
      text: "取消",
    });

    confirmBtn.addEventListener("click", () => {
      const supplement = input.value.trim();
      card.addClass("ui-approval-approved");
      setCardStatus(card, "已允许");
      disableApprovalButtons(card);
      tab.messagesEl
        .querySelectorAll(
          ".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)",
        )
        .forEach((el) => {
          el.addClass("ui-approval-approved");
          setCardStatus(el as HTMLElement, "已包含在审批中");
          disableApprovalButtons(el as HTMLElement);
        });
      if (tab.client.hasPendingApproval()) {
        tab.client.resolvePermission(true);
      }
      if (supplement) {
        const msg = `用户允许并补充指令："${supplement}"。请按补充指令继续执行。`;
        addUserMessage(tab.messagesEl, msg);
        tab.client.sendMessage(msg);
      }
    });

    cancelBtn.addEventListener("click", () => {
      createApprovalButtons(actionsEl, tool, card, {
        onApprove: (t, c) => this.handleTabApprove(tab, t, c),
        onReject: (t, c) => this.handleTabReject(tab, t, c),
        onSupplement: (t, c) => this.handleTabSupplement(tab, t, c),
      });
    });

    input.focus();
  }

  // ─── Tab Callbacks: Result / Error / Exit ───

  private onTabResult(tabId: string, event: ResultEvent): void {
    const tab = this.getTab(tabId);
    if (!tab) return;

    this.clearStatusTracking(tab);
    removeWaitingIndicator(tab.messagesEl);
    tab.turnCount++;
    tab.turnActive = false;
    tab.isProcessing = false;
    tab.deniedTools = [];
    if (event.is_error) {
      addSystemMessage(tab.messagesEl, `会话结束: ${event.subtype}`);
    }
    finalizeAITurn(tab.currentTurnEl);
    tab.currentTurnEl = null;
    tab.compThinkingRef.el = null;
    tab.compToolsRef.el = null;
    tab.compContentRef.el = null;
    tab.currentToolRowRef.el = null;
    const cost = event.total_cost_usd;
    if (cost > 0) {
      addSystemMessage(
        tab.messagesEl,
        `完成 · $${cost.toFixed(4)} · ${event.duration_ms}ms`,
      );
    }
    tab.sendBtn.disabled = false;
  }

  private onTabError(tabId: string, error: string): void {
    const tab = this.getTab(tabId);
    if (!tab) return;
    addSystemMessage(tab.messagesEl, `错误: ${error}`);
    this.resetTabToIdle(tab, "");
  }

  private onTabExit(tabId: string, code: number | null): void {
    const tab = this.getTab(tabId);
    if (!tab) return;
    this.clearStatusTracking(tab);
    tab.headerStatusEl.textContent = "disconnected";
    tab.headerStatusEl.removeClass("ui-status-connected");
    tab.isProcessing = false;
    tab.sendBtn.disabled = false;
  }

  private resetTabToIdle(tab: UITab, message: string): void {
    this.clearStatusTracking(tab);
    tab.isProcessing = false;
    tab.deniedTools = [];
    finalizeAITurn(tab.currentTurnEl);
    tab.currentTurnEl = null;
    tab.compThinkingRef.el = null;
    tab.compToolsRef.el = null;
    tab.compContentRef.el = null;
    tab.currentToolRowRef.el = null;
    tab.sendBtn.disabled = false;
    if (message) addSystemMessage(tab.messagesEl, message);
  }
}
