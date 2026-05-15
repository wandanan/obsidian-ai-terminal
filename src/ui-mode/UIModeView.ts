// UIModeView.ts — Multi-Tab Chat View
// Each tab has an independent ClaudeSDKProvider, message history, and UI state.
// Tab state is preserved across view transitions (UI ↔ CLI) via SessionRegistry.

import { FileSystemAdapter, ItemView, WorkspaceLeaf } from "obsidian";
import { isPermissionError } from "../utils";
import { ClaudeSDKProvider } from "./ClaudeSDKProvider";
import { DirSuggestModal } from "../terminal/dir-suggest-modal";
import {
  listSessions,
  type SDKSessionInfo,
} from "@anthropic-ai/claude-agent-sdk";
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
  permissionMode: 'manual' | 'auto';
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

  // Metadata
  title: string;
  firstMessage: string;
  createdAt: number;
  lastActivityAt: number;

  // DOM
  containerEl: HTMLDivElement;
  messagesEl: HTMLDivElement;
  inputEl: HTMLTextAreaElement;
  sendBtn: HTMLButtonElement;
  headerStatusEl: HTMLElement;
  headerCwdEl: HTMLElement;

  // Streaming state
  streamingState: StreamingState | null;
  turnCount: number;
  isProcessing: boolean;
  turnActive: boolean;
  messageQueue: string[];
  isComposing: boolean;
  deniedTools: DeniedToolCall[];
  slashCommands: string[];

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
  position: relative;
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
  user-select: none !important;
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

/* ═══ Tab Rename Input ═══ */
.ai-terminal-ui-mode .ui-mode-tab-rename-input {
  font-size: 12px;
  padding: 1px 4px;
  border: 1px solid var(--interactive-accent);
  border-radius: 3px;
  background: var(--background-primary);
  color: var(--text-normal);
  outline: none;
  width: 100px;
  font-family: inherit;
}

/* ═══ History Panel ═══ */
.ai-terminal-ui-mode .ui-mode-history-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 999;
  background: transparent;
}
.ai-terminal-ui-mode .ui-mode-history-panel {
  position: absolute;
  top: 36px;
  left: 4px;
  width: 360px;
  max-height: 420px;
  background: var(--background-primary);
  border: 1px solid var(--background-modifier-border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.15);
  z-index: 1000;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.ai-terminal-ui-mode .ui-mode-history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-bottom: 1px solid var(--background-modifier-border);
}
.ai-terminal-ui-mode .ui-mode-history-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-normal);
}
.ai-terminal-ui-mode .ui-mode-history-close {
  padding: 2px 6px;
  font-size: 16px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-history-close:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}
.ai-terminal-ui-mode .ui-mode-history-search {
  padding: 8px 14px;
  border-bottom: 1px solid var(--background-modifier-border);
}
.ai-terminal-ui-mode .ui-mode-history-search input {
  width: 100%;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-secondary);
  color: var(--text-normal);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.ai-terminal-ui-mode .ui-mode-history-search input:focus {
  border-color: var(--interactive-accent);
}
.ai-terminal-ui-mode .ui-mode-history-list {
  flex: 1;
  overflow-y: auto;
  max-height: 320px;
}
.ai-terminal-ui-mode .ui-mode-history-item {
  display: flex;
  align-items: flex-start;
  padding: 10px 14px;
  cursor: pointer;
  border-bottom: 1px solid var(--background-modifier-border);
  transition: background 0.1s ease;
  gap: 10px;
}
.ai-terminal-ui-mode .ui-mode-history-item:hover {
  background: var(--background-modifier-hover);
}
.ai-terminal-ui-mode .ui-mode-history-item-icon {
  font-size: 14px;
  flex-shrink: 0;
  margin-top: 2px;
}
.ai-terminal-ui-mode .ui-mode-history-item-body {
  flex: 1;
  min-width: 0;
}
.ai-terminal-ui-mode .ui-mode-history-item-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-normal);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-terminal-ui-mode .ui-mode-history-item-meta {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 2px;
  display: flex;
  gap: 8px;
}
.ai-terminal-ui-mode .ui-mode-history-item-cwd {
  font-family: var(--font-monospace);
  font-size: 10px;
  color: var(--text-faint);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-terminal-ui-mode .ui-mode-history-item-preview {
  font-size: 11px;
  color: var(--text-faint);
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-style: italic;
}
.ai-terminal-ui-mode .ui-mode-history-item-delete {
  padding: 2px 6px;
  font-size: 14px;
  border: none;
  background: transparent;
  color: var(--text-faint);
  cursor: pointer;
  border-radius: 4px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.1s ease;
}
.ai-terminal-ui-mode .ui-mode-history-item:hover .ui-mode-history-item-delete {
  opacity: 1;
}
.ai-terminal-ui-mode .ui-mode-history-item-delete:hover {
  background: var(--background-modifier-hover);
  color: var(--text-error);
}
.ai-terminal-ui-mode .ui-mode-history-empty {
  padding: 24px;
  text-align: center;
  color: var(--text-faint);
  font-size: 12px;
}
.ai-terminal-ui-mode .ui-mode-commands-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 999;
  background: transparent;
}
.ai-terminal-ui-mode .ui-mode-commands-panel {
  position: absolute;
  bottom: 48px;
  left: 4px;
  width: 320px;
  max-height: 360px;
  background: var(--background-primary);
  border: 1px solid var(--background-modifier-border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.15);
  z-index: 1000;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.ai-terminal-ui-mode .ui-mode-commands-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-bottom: 1px solid var(--background-modifier-border);
}
.ai-terminal-ui-mode .ui-mode-commands-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-normal);
}
.ai-terminal-ui-mode .ui-mode-commands-close {
  padding: 2px 6px;
  font-size: 16px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-commands-close:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}
.ai-terminal-ui-mode .ui-mode-commands-search {
  padding: 8px 14px;
  border-bottom: 1px solid var(--background-modifier-border);
}
.ai-terminal-ui-mode .ui-mode-commands-search input {
  width: 100%;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-secondary);
  color: var(--text-normal);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.ai-terminal-ui-mode .ui-mode-commands-search input:focus {
  border-color: var(--interactive-accent);
}
.ai-terminal-ui-mode .ui-mode-commands-list {
  flex: 1;
  overflow-y: auto;
  max-height: 280px;
}
.ai-terminal-ui-mode .ui-mode-commands-item {
  display: flex;
  align-items: center;
  padding: 8px 14px;
  cursor: pointer;
  border-bottom: 1px solid var(--background-modifier-border);
  transition: background 0.1s ease;
  gap: 10px;
}
.ai-terminal-ui-mode .ui-mode-commands-item:hover {
  background: var(--background-modifier-hover);
}
.ai-terminal-ui-mode .ui-mode-commands-item-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-normal);
  font-family: var(--font-monospace);
}
.ai-terminal-ui-mode .ui-mode-commands-empty {
  padding: 24px;
  text-align: center;
  color: var(--text-faint);
  font-size: 12px;
}
`;

// ── UIModeView ──

export class UIModeView extends ItemView {
  private options: UIModeOptions;
  private registry: SessionRegistry;
  private tabs: UITab[] = [];
  private activeTabId: string | null = null;
  private tabCounter = 0;

  // History panel
  private historyPanelEl: HTMLDivElement | null = null;
  private historyPanelOverlay: HTMLElement | null = null;

  // Commands panel
  private commandsPanelEl: HTMLDivElement | null = null;
  private commandsPanelOverlay: HTMLElement | null = null;

  // Settings-backed data
  // DOM
  private tabBarEl!: HTMLDivElement;
  private tabButtonsContainer!: HTMLDivElement;
  private surfaceEl!: HTMLDivElement;
  private cwdBtnEl!: HTMLButtonElement;
  private permBtnEl!: HTMLButtonElement;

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
    // Save DOM content and detach sessions (SDK persists session data automatically)
    for (const tab of this.tabs) {
      savedTabsContent.set(tab.id, {
        messagesHtml: tab.messagesEl.innerHTML,
        inputValue: tab.inputEl.value,
      });
      tab.client.detach();
      this.registry.detach(tab.id);
      this.cleanupTabDOM(tab);
    }
    this.tabs = [];
    this.activeTabId = null;

    // Close panels if open
    this.closeHistoryPanel();
    this.closeCommandsPanel();
  }

  // ─── Tab Bar Rendering ───

  private renderTabBar(): void {
    this.tabBarEl = this.contentEl.createDiv({ cls: "ui-mode-tab-bar" });
    this.tabButtonsContainer = this.tabBarEl.createDiv({ cls: "ui-mode-tab-buttons" });

    const actions = this.tabBarEl.createDiv({ cls: "ui-mode-tab-actions" });

    const addBtn = actions.createEl("button", { text: "+", cls: "ui-mode-tab-add" });
    addBtn.addEventListener("click", () => this.addUITab(this.options.cwd));

    const cwdBtn = actions.createEl("button", { text: "workspace", cls: "ui-mode-tab-cwd" });
    this.cwdBtnEl = cwdBtn;
    cwdBtn.title = this.options.cwd || "";
    cwdBtn.addEventListener("click", () => {
      const adapter = this.app.vault.adapter;
      const vaultRoot = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "";
      const modal = new DirSuggestModal(
        this.app,
        this.options.cwd,
        vaultRoot,
        (chosenPath: string) => {
          this.addUITab(chosenPath);
        }
      );
      modal.open();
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
    const tab = this.tabs.find(t => t.id === id);
    if (tab) return tab.title;
    return "New Chat";
  }

  private folderName(cwd: string): string {
    const p = cwd.replace(/[\\/]+$/, "");
    const idx = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
    return idx >= 0 ? p.slice(idx + 1) : p;
  }

  // ─── Tab DOM Building ───

  private buildTab(id: string, cwd: string, client: ClaudeSDKProvider): UITab {
    const containerEl = this.surfaceEl.createDiv({ cls: "ui-mode-tab-container" });
    containerEl.style.display = "none";

    // Header
    const header = containerEl.createDiv({ cls: "ui-mode-header" });
    const titleGroup = header.createDiv({ cls: "ui-mode-header-left" });
    titleGroup.createEl("span", { text: this.options.toolName, cls: "ui-mode-title" });
    const headerCwdEl = titleGroup.createEl("span", { cls: "ui-mode-header-cwd", text: this.folderName(cwd) });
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
    inputEl.addEventListener("compositionstart", () => {
      const tab = this.getTab(id);
      if (tab) tab.isComposing = true;
    });
    inputEl.addEventListener("compositionend", () => {
      const tab = this.getTab(id);
      if (tab) tab.isComposing = false;
    });
    inputEl.addEventListener("keydown", (e) => {
      const composing = e.isComposing || (e as KeyboardEvent & { keyCode?: number }).keyCode === 229;
      const tab = this.getTab(id);
      if (composing || tab?.isComposing) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.handleSendOrAbort();
      } else if (e.key === "Escape") {
        this.abortCurrentTab();
      }
    });

    const actions = inputContainer.createDiv({ cls: "ui-mode-actions" });
    actions.style.display = "flex";
    actions.style.alignItems = "center";
    actions.style.gap = "6px";
    const sendBtn = actions.createEl("button", { text: "发送", cls: "ui-mode-send-btn" });
    sendBtn.addEventListener("click", () => this.handleSendOrAbort());
    sendBtn.disabled = true;
    const historyBtn = actions.createEl("button", { text: "History", cls: "ui-mode-tab-add" });
    historyBtn.style.cssText = "margin-left: auto;";
    historyBtn.addEventListener("click", () => { this.toggleHistoryPanel().catch(console.error); });
    const commandsBtn = actions.createEl("button", { text: "Commands", cls: "ui-mode-tab-add" });
    commandsBtn.addEventListener("click", () => { this.toggleCommandsPanel(); });
    const permBtn = actions.createEl("button", {
      text: this.options.permissionMode === "auto" ? "Auto" : "Manual",
      cls: "ui-mode-tab-cwd",
    });
    permBtn.title = "Toggle permission mode (takes effect for new tabs)";
    this.permBtnEl = permBtn;
    permBtn.addEventListener("click", () => {
      const newMode = this.options.permissionMode === "auto" ? "manual" : "auto";
      this.options.permissionMode = newMode;
      permBtn.textContent = newMode === "auto" ? "Auto" : "Manual";
    });

    // Tab button
    const { tabBtnEl, closeBtnEl } = this.renderTabButton(id);

    // Double-click to rename
    tabBtnEl.addEventListener("dblclick", () => this.startTabRename(id));

    return {
      id,
      cwd,
      client,
      title: "New Chat",
      firstMessage: "",
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      containerEl,
      messagesEl,
      inputEl,
      sendBtn,
      headerStatusEl,
      headerCwdEl,
      streamingState: null,
      turnCount: 0,
      isProcessing: false,
      turnActive: false,
      deniedTools: [],
      slashCommands: [],
      messageQueue: [],
      isComposing: false,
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

  addUITab(cwd: string, resumeSessionId?: string): string {
    const id = `ui-tab-${++this.tabCounter}`;

    // Ensure clean message store
    savedTabsContent.delete(id);

    // Create callbacks and register with SessionRegistry
    const callbacks = this.createTabCallbacks(id);
    const entry = this.registry.createUI(id, cwd, this.options.pluginDir, callbacks, this.options.permissionMode);

    // Build DOM
    const tab = this.buildTab(id, cwd, entry.client);
    // Use folder name as default title until first message auto-titles
    tab.title = this.folderName(cwd);
    tab.tabBtnEl.querySelector(".ui-mode-tab-label")!.textContent = tab.title;
    this.tabs.push(tab);
    this.switchToUITab(id);

    // Start or resume the SDK session
    try {
      if (resumeSessionId) {
        addSystemMessage(tab.messagesEl, "正在恢复会话...");
        entry.client.resumeSession(resumeSessionId);
      } else {
        // Don't auto-start — wait for user's first message
        tab.sendBtn.disabled = false;
        tab.headerStatusEl.textContent = "ready";
        tab.headerStatusEl.addClass("ui-status-connected");
        addSystemMessage(tab.messagesEl, `${this.options.toolName} 就绪，输入消息开始对话`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[ui-mode] addUITab start error:", message);
      addSystemMessage(tab.messagesEl, `启动失败: ${message}`);
      tab.headerStatusEl.textContent = "error";
      tab.sendBtn.disabled = true;
    }

    return id;
  }

  private reattachUITab(entry: UISessionEntry): string {
    const id = entry.id;
    const cwd = entry.cwd;

    // If the session has ended (idle reattach, not mid-conversation switch),
    // reset the client so the first message starts a fresh session instead of
    // resuming old conversation history as phantom user messages.
    if (!entry.client.running) {
      entry.client.reset();
    }

    // Create fresh callbacks and reattach
    const callbacks = this.createTabCallbacks(id);
    entry.client.reattach(callbacks);

    // Build DOM
    const tab = this.buildTab(id, cwd, entry.client);

    // Only restore saved content for still-running sessions.
    // For reset sessions, start clean so old phantom messages don't appear.
    const saved = savedTabsContent.get(id);
    if (saved && entry.client.running) {
      tab.messagesEl.innerHTML = saved.messagesHtml;
      tab.inputEl.value = saved.inputValue;
      scrollToBottom(tab.messagesEl);
    } else if (saved && !entry.client.running) {
      // Old session was reset — clear saved content to prevent phantom messages
      savedTabsContent.delete(id);
    } else {
      addSystemMessage(tab.messagesEl, "会话已恢复");
    }

    // Already connected session — enable send button and update status
    tab.sendBtn.disabled = false;
    tab.headerStatusEl.textContent = entry.client.running ? "connected" : "ready";
    if (entry.client.running) {
      tab.headerStatusEl.addClass("ui-status-connected");
    }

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

    // Update cwd button tooltip to reflect active tab's working directory
    if (this.cwdBtnEl) {
      this.cwdBtnEl.title = tab.cwd;
    }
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

    // Save conversation history before destroying old session
    const savedHtml = oldTab.messagesEl.innerHTML;

    // Dispose old SDK session
    this.registry.dispose(id);

    // Remove old DOM
    oldTab.containerEl.remove();
    oldTab.tabBtnEl.remove();

    // Create new SDK session with new cwd
    const callbacks = this.createTabCallbacks(id);
    const entry = this.registry.createUI(id, newCwd, this.options.pluginDir, callbacks, this.options.permissionMode);

    // Build new DOM
    const newTab = this.buildTab(id, newCwd, entry.client);
    newTab.cwd = newCwd;
    this.tabs[idx] = newTab;

    // Restore conversation history
    newTab.messagesEl.innerHTML = savedHtml;
    addSystemMessage(newTab.messagesEl, `工作目录已切换至: ${newCwd}`);
    scrollToBottom(newTab.messagesEl);

    // Ready for user input — don't auto-start the model
    newTab.sendBtn.disabled = false;
    newTab.headerStatusEl.textContent = "ready";
    newTab.headerStatusEl.addClass("ui-status-connected");

    if (wasActive) {
      this.switchToUITab(id);
    }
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
    if (!text) return;

    // Auto-title from first message
    this.autoTitleFromFirstMessage(tab, text);

    if (tab.isProcessing) {
      // Queue the message for after current response finishes
      if (tab.messageQueue.length >= 3) {
        addSystemMessage(tab.messagesEl, "排队已满（最多3条），请等候");
        return;
      }
      tab.messageQueue.push(text);
      addUserMessage(tab.messagesEl, text);
      tab.inputEl.value = "";
      tab.inputEl.style.height = "auto";
      addSystemMessage(tab.messagesEl, `消息已排队 (${tab.messageQueue.length}/3)`);
      return;
    }

    addUserMessage(tab.messagesEl, text);
    tab.inputEl.value = "";
    tab.inputEl.style.height = "auto";
    tab.turnActive = false;
    tab.deniedTools = [];
    showWaitingIndicator(tab.messagesEl);
    tab.isProcessing = true;
    this.updateSendBtnState(tab);
    try {
      tab.client.sendMessage(text);
    } catch (err) {
      tab.isProcessing = false;
      this.updateSendBtnState(tab);
      removeWaitingIndicator(tab.messagesEl);
      const message = err instanceof Error ? err.message : String(err);
      console.error("[ui-mode] sendMessage error:", message);
      addSystemMessage(tab.messagesEl, `发送失败: ${message}`);
    }
  }

  private handleSendOrAbort(): void {
    const tab = this.getActiveTab();
    if (!tab) return;
    if (tab.isProcessing) {
      if (tab.inputEl.value.trim()) {
        this.sendMessage();
      } else {
        this.abortCurrentTab();
      }
    } else {
      this.sendMessage();
    }
  }

  private updateSendBtnState(tab: UITab): void {
    if (tab.isProcessing) {
      tab.sendBtn.textContent = "停止";
      tab.sendBtn.addClass("stop");
    } else {
      tab.sendBtn.textContent = "发送";
      tab.sendBtn.removeClass("stop");
    }
  }

  private abortCurrentTab(): void {
    const tab = this.getActiveTab();
    if (!tab) return;
    if (!tab.isProcessing) return;
    tab.client.kill();
    tab.messageQueue = [];
    this.resetTabToIdle(tab, "已终止回复");
    tab.inputEl.focus();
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

    this.registry.updateUISessionId(tabId, event.session_id);
    tab.headerStatusEl.textContent = "connected";
    tab.headerStatusEl.addClass("ui-status-connected");
    tab.sendBtn.disabled = false;
    tab.slashCommands = event.slash_commands ?? [];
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
          // Agentic loop: reset component refs so each iteration's
          // thinking / tools / content sections are created inline
          // in chronological order instead of being grouped.
          tab.compThinkingRef.el = null;
          tab.compToolsRef.el = null;
          tab.compContentRef.el = null;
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
      // Always render inside the active AI turn so the approval card
      // appears inline with the tool call that triggered it.
      const parent = tab.currentTurnEl ||
        (tab.messagesEl.lastElementChild?.classList.contains("ui-ai-turn")
          ? tab.messagesEl.lastElementChild as HTMLElement
          : tab.messagesEl);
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

    if (event.session_id) {
      this.registry.updateUISessionId(tabId, event.session_id);
    }
    this.clearStatusTracking(tab);
    removeWaitingIndicator(tab.messagesEl);
    tab.turnCount++;
    tab.lastActivityAt = Date.now();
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
    this.updateSendBtnState(tab);
    this.drainMessageQueue(tab);
  }

  private drainMessageQueue(tab: UITab): void {
    if (tab.messageQueue.length === 0) return;
    const next = tab.messageQueue.shift()!;
    // Small delay so the user sees the queue drain
    setTimeout(() => {
      tab.deniedTools = [];
      showWaitingIndicator(tab.messagesEl);
      tab.isProcessing = true;
      this.updateSendBtnState(tab);
      try {
        tab.client.sendMessage(next);
      } catch (err) {
        tab.isProcessing = false;
        this.updateSendBtnState(tab);
        removeWaitingIndicator(tab.messagesEl);
        const message = err instanceof Error ? err.message : String(err);
        console.error("[ui-mode] drainMessageQueue error:", message);
        addSystemMessage(tab.messagesEl, `发送失败: ${message}`);
      }
    }, 200);
  }

  private onTabError(tabId: string, error: string): void {
    const tab = this.getTab(tabId);
    if (!tab) return;
    addSystemMessage(tab.messagesEl, `错误: ${error}`);
    this.drainMessageQueue(tab);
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
    this.updateSendBtnState(tab);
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
    this.updateSendBtnState(tab);
    if (message) addSystemMessage(tab.messagesEl, message);
  }

  // ─── Auto Title ───

  private autoTitleFromFirstMessage(tab: UITab, text: string): void {
    if (tab.turnCount === 0) {
      tab.firstMessage = text.length > 30 ? text.substring(0, 30) + "…" : text;
      if (tab.title === "New Chat") {
        tab.title = tab.firstMessage;
        const labelEl = tab.tabBtnEl.querySelector(".ui-mode-tab-label") as HTMLElement;
        if (labelEl) labelEl.textContent = tab.title;
      }
    }
  }

  // ─── Tab Rename (F6) ───

  private startTabRename(id: string): void {
    const tab = this.getTab(id);
    if (!tab) return;

    const labelEl = tab.tabBtnEl.querySelector(".ui-mode-tab-label") as HTMLElement;
    if (!labelEl) return;

    const original = tab.title;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "ui-mode-tab-rename-input";
    input.value = original;
    labelEl.replaceWith(input);
    input.focus();
    input.select();

    const finish = () => {
      const newTitle = input.value.trim() || original;
      tab.title = newTitle;
      const newLabel = document.createElement("span");
      newLabel.className = "ui-mode-tab-label";
      newLabel.textContent = newTitle;
      input.replaceWith(newLabel);
    };

    input.addEventListener("blur", finish);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish();
      } else if (e.key === "Escape") {
        input.value = original;
        finish();
      }
    });
  }

  // ─── History Panel (F5) — powered by SDK listSessions / getSessionMessages ───

  private async toggleHistoryPanel(): Promise<void> {
    if (this.historyPanelEl) {
      this.closeHistoryPanel();
    } else {
      await this.renderHistoryPanel();
    }
  }

  private async renderHistoryPanel(): Promise<void> {
    this.closeHistoryPanel();

    // Overlay for outside-click detection
    const overlay = this.contentEl.createDiv({ cls: "ui-mode-history-overlay" });
    overlay.addEventListener("click", () => this.closeHistoryPanel());
    this.historyPanelOverlay = overlay;

    // Panel
    const panel = this.contentEl.createDiv({ cls: "ui-mode-history-panel" });
    this.historyPanelEl = panel;

    // Header
    const header = panel.createDiv({ cls: "ui-mode-history-header" });
    header.createSpan({ cls: "ui-mode-history-title", text: "最近对话" });
    const closeBtn = header.createEl("button", { cls: "ui-mode-history-close", text: "×" });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.closeHistoryPanel();
    });

    // Search
    const searchContainer = panel.createDiv({ cls: "ui-mode-history-search" });
    const searchInput = searchContainer.createEl("input", { type: "text", placeholder: "搜索..." });

    // List
    const listEl = panel.createDiv({ cls: "ui-mode-history-list" });
    listEl.createDiv({ cls: "ui-mode-history-empty", text: "加载中..." });

    // Fetch sessions from SDK (stored on disk, no manual tracking needed)
    const adapter = this.app.vault.adapter;
    const vaultRoot = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "";
    let sessions: SDKSessionInfo[] = [];
    try {
      sessions = await listSessions({ dir: vaultRoot, limit: 50 });
    } catch {
      sessions = [];
    }

    // Search filter
    const renderFiltered = (filter: string) => {
      listEl.empty();
      const filtered = filter
        ? sessions.filter(
            (s) =>
              (s.customTitle || s.summary || "").toLowerCase().includes(filter.toLowerCase()) ||
              (s.firstPrompt || "").toLowerCase().includes(filter.toLowerCase())
          )
        : sessions;

      if (filtered.length === 0) {
        listEl.createDiv({ cls: "ui-mode-history-empty", text: "暂无对话记录" });
        return;
      }
      for (const s of filtered) {
        this.renderHistoryItem(listEl, s);
      }
    };

    renderFiltered("");
    searchInput.addEventListener("input", () => renderFiltered(searchInput.value));
    searchInput.focus();
  }

  private closeHistoryPanel(): void {
    if (this.historyPanelOverlay) {
      this.historyPanelOverlay.remove();
      this.historyPanelOverlay = null;
    }
    if (this.historyPanelEl) {
      this.historyPanelEl.remove();
      this.historyPanelEl = null;
    }
  }

  private renderHistoryItem(listEl: HTMLElement, session: SDKSessionInfo): void {
    const item = listEl.createDiv({ cls: "ui-mode-history-item" });
    const title = session.customTitle || session.summary || "未命名对话";

    item.createSpan({ cls: "ui-mode-history-item-icon", text: "📁" });
    const body = item.createDiv({ cls: "ui-mode-history-item-body" });
    body.createDiv({ cls: "ui-mode-history-item-title", text: title });

    const meta = body.createDiv({ cls: "ui-mode-history-item-meta" });
    meta.createSpan({ text: this.formatRelativeTime(session.lastModified) });

    if (session.cwd) {
      body.createDiv({ cls: "ui-mode-history-item-cwd", text: session.cwd });
    }
    if (session.firstPrompt) {
      body.createDiv({ cls: "ui-mode-history-item-preview", text: session.firstPrompt });
    }

    // Click to resume
    item.addEventListener("click", () => {
      this.resumeFromHistory(session);
    });
  }

  private formatRelativeTime(timestamp: number): string {
    const diff = Date.now() - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return "刚刚";
    if (minutes < 60) return `${minutes}分钟前`;
    if (hours < 24) return `${hours}小时前`;
    if (days < 7) return `${days}天前`;
    if (days < 30) return `${days}天前`;
    return new Date(timestamp).toLocaleDateString("zh-CN");
  }

  private resumeFromHistory(session: SDKSessionInfo): void {
    this.closeHistoryPanel();
    const cwd = session.cwd || this.options.cwd;
    this.addUITab(cwd, session.sessionId);
  }

  // ─── Commands Panel — slash command discoverability ───

  private toggleCommandsPanel(): void {
    if (this.commandsPanelEl) {
      this.closeCommandsPanel();
    } else {
      this.renderCommandsPanel();
    }
  }

  private renderCommandsPanel(): void {
    this.closeCommandsPanel();

    const activeTab = this.activeTabId ? this.getTab(this.activeTabId) : null;
    const commands = activeTab?.slashCommands ?? [];

    // Overlay for outside-click detection
    const overlay = this.contentEl.createDiv({ cls: "ui-mode-commands-overlay" });
    overlay.addEventListener("click", () => this.closeCommandsPanel());
    this.commandsPanelOverlay = overlay;

    // Panel
    const panel = this.contentEl.createDiv({ cls: "ui-mode-commands-panel" });
    this.commandsPanelEl = panel;

    // Header
    const header = panel.createDiv({ cls: "ui-mode-commands-header" });
    header.createSpan({ cls: "ui-mode-commands-title", text: "可用命令" });
    const closeBtn = header.createEl("button", { cls: "ui-mode-commands-close", text: "×" });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.closeCommandsPanel();
    });

    if (commands.length === 0) {
      const hint = !activeTab
        ? "请先打开一个会话"
        : "当前会话无可用命令（等待 AI 初始化...）";
      panel.createDiv({ cls: "ui-mode-commands-empty", text: hint });
      return;
    }

    // Search
    const searchContainer = panel.createDiv({ cls: "ui-mode-commands-search" });
    const searchInput = searchContainer.createEl("input", { type: "text", placeholder: "搜索命令..." });

    // List
    const listEl = panel.createDiv({ cls: "ui-mode-commands-list" });

    const renderFiltered = (filter: string) => {
      listEl.empty();
      const filtered = filter
        ? commands.filter((c) => c.toLowerCase().includes(filter.toLowerCase()))
        : commands;

      if (filtered.length === 0) {
        listEl.createDiv({ cls: "ui-mode-commands-empty", text: "无匹配命令" });
        return;
      }
      for (const cmd of filtered) {
        const item = listEl.createDiv({ cls: "ui-mode-commands-item" });
        item.createSpan({ cls: "ui-mode-commands-item-name", text: cmd });
        item.addEventListener("click", () => {
          const tab = this.activeTabId ? this.getTab(this.activeTabId) : null;
          if (tab) {
            tab.inputEl.value = cmd + " ";
            tab.inputEl.focus();
            tab.inputEl.dispatchEvent(new Event("input"));
          }
          this.closeCommandsPanel();
        });
      }
    };

    renderFiltered("");
    searchInput.addEventListener("input", () => renderFiltered(searchInput.value));
    searchInput.focus();
  }

  private closeCommandsPanel(): void {
    if (this.commandsPanelOverlay) {
      this.commandsPanelOverlay.remove();
      this.commandsPanelOverlay = null;
    }
    if (this.commandsPanelEl) {
      this.commandsPanelEl.remove();
      this.commandsPanelEl = null;
    }
  }
}
