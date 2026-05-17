// UIModeView.ts — Multi-Tab Chat View
// Each tab has an independent ClaudeSDKProvider, message history, and UI state.
// Tab state is preserved across view transitions (UI ↔ CLI) via SessionRegistry.

import { FileSystemAdapter, ItemView, WorkspaceLeaf, MarkdownView } from "obsidian";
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
  FileMention,
} from "./claude-types";
import { loadStyles } from "./ui-styles";
import { loadThemeTokens } from "./theme/tokens";
import { svgSettings, svgSkills, svgWorkflow, svgMemory } from "./ui-icons";
import { TERMINAL_VIEW_TYPE } from "../terminal/terminal-view";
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
  forceScrollToBottom,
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
import { InputManager } from "./input/InputManager";
import { SkillsPanel } from "./capabilities/SkillsPanel";
import { WorkflowsPanel, DEFAULT_WORKFLOWS } from "./capabilities/WorkflowsPanel";
import { MemoryPanel } from "./capabilities/MemoryPanel";
import { NoteTypeDetector } from "./context/NoteTypeDetector";
import { QuickActions } from "./context/QuickActions";
import { ModelManager } from "./models/ModelManager";
import type { ModelConfig } from "./models/ModelManager";
import { ModelPanel, injectModelPanelStyles } from "./models/ModelPanel";
import { SkillManager } from "./models/SkillManager";
import { MemoryManager } from "./models/MemoryManager";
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
  activeModelName?: string;
  onActiveModelChange?: (name: string) => void;
  enabledSkills?: string[];
  onSkillsChange?: (skills: string[]) => void;
  systemRules?: string;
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
  headerStatusEl: HTMLElement | null;
  headerCwdEl: HTMLElement | null;
  lastCost: string;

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
  _lastToolRowEl: HTMLElement | null;  // survives agentic loop resets for row recycling
  _lastThinkingBodyEl: HTMLElement | null;  // survives agentic loop resets for thinking recycling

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
  background: var(--color-bg-alt);
  border-bottom: 1px solid var(--color-border);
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
  color: var(--color-text-muted);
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
  background: var(--color-surface-hover);
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-tab-btn.active {
  background: var(--color-bg);
  color: var(--color-accent);
  border-color: var(--color-border-accent);
  border-bottom: 2px solid var(--color-accent);
}
.ai-terminal-ui-mode .ui-mode-tab-btn-notify::after {
  content: '';
  position: absolute;
  top: 4px;
  right: 4px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--color-warning);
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
  color: var(--color-text-muted);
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
  background: var(--color-surface-hover);
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-tab-add,
.ai-terminal-ui-mode .ui-mode-tab-cwd {
  padding: 2px 8px;
  font-size: 13px;
  line-height: 1.4;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-tab-add:hover,
.ai-terminal-ui-mode .ui-mode-tab-cwd:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
  border-color: var(--color-border);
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
  border: 1px solid var(--color-accent);
  border-radius: 3px;
  background: var(--color-bg);
  color: var(--color-text);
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
  background: var(--color-bg);
  border: 1px solid var(--color-border);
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
  border-bottom: 1px solid var(--color-border);
}
.ai-terminal-ui-mode .ui-mode-history-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-history-close {
  padding: 2px 6px;
  font-size: 16px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-history-close:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-history-search {
  padding: 8px 14px;
  border-bottom: 1px solid var(--color-border);
}
.ai-terminal-ui-mode .ui-mode-history-search input {
  width: 100%;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-alt);
  color: var(--color-text);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.ai-terminal-ui-mode .ui-mode-history-search input:focus {
  border-color: var(--color-accent);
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
  border-bottom: 1px solid var(--color-border);
  transition: background 0.1s ease;
  gap: 10px;
}
.ai-terminal-ui-mode .ui-mode-history-item:hover {
  background: var(--color-surface-hover);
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
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-terminal-ui-mode .ui-mode-history-item-meta {
  font-size: 11px;
  color: var(--color-text-muted);
  margin-top: 2px;
  display: flex;
  gap: 8px;
}
.ai-terminal-ui-mode .ui-mode-history-item-cwd {
  font-family: var(--font-monospace);
  font-size: 10px;
  color: var(--color-text-muted);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-terminal-ui-mode .ui-mode-history-item-preview {
  font-size: 11px;
  color: var(--color-text-muted);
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
  color: var(--color-text-muted);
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
  background: var(--color-surface-hover);
  color: var(--color-danger);
}
.ai-terminal-ui-mode .ui-mode-history-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-muted);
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
  background: var(--color-bg);
  border: 1px solid var(--color-border);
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
  border-bottom: 1px solid var(--color-border);
}
.ai-terminal-ui-mode .ui-mode-commands-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-commands-close {
  padding: 2px 6px;
  font-size: 16px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-commands-close:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-commands-search {
  padding: 8px 14px;
  border-bottom: 1px solid var(--color-border);
}
.ai-terminal-ui-mode .ui-mode-commands-search input {
  width: 100%;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-alt);
  color: var(--color-text);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.ai-terminal-ui-mode .ui-mode-commands-search input:focus {
  border-color: var(--color-accent);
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
  border-bottom: 1px solid var(--color-border);
  transition: background 0.1s ease;
  gap: 10px;
}
.ai-terminal-ui-mode .ui-mode-commands-item:hover {
  background: var(--color-surface-hover);
}
.ai-terminal-ui-mode .ui-mode-commands-item-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  font-family: var(--font-monospace);
}
.ai-terminal-ui-mode .ui-mode-commands-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-muted);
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
  private topBarSignalDotEl!: HTMLSpanElement;

  // New module instances (C11 integration)
  private inputManager: InputManager | null = null;
  private skillsPanel: SkillsPanel | null = null;
  private workflowsPanel: WorkflowsPanel | null = null;
  private memoryPanel: MemoryPanel | null = null;
  private noteTypeDetector: NoteTypeDetector | null = null;
  private quickActions: QuickActions | null = null;
  private contextSectionEl: HTMLDivElement | null = null;
  private skillsPopupEl: HTMLDivElement | null = null;
  private workflowsPopupEl: HTMLDivElement | null = null;
  private memoryPopupEl: HTMLDivElement | null = null;
  private activeCapPopup: 'skills' | 'workflows' | 'memory' | null = null;

  // Model management
  private modelManager: ModelManager | null = null;
  private modelPanel: ModelPanel | null = null;
  private activeModelConfig: ModelConfig | null = null;
  private modelIndicatorBtn: HTMLButtonElement | null = null;

  // Skill & Memory management
  private skillManager: SkillManager | null = null;
  private memoryManager: MemoryManager | null = null;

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

  /** 由插件调用：实时推送系统规则到所有活跃 Tab */
  updateSystemRules(rules: string): void {
    this.options.systemRules = rules;
    for (const tab of this.tabs) {
      tab.client.setSystemRules(rules);
    }
  }

  // ─── Lifecycle ───

  async onOpen(): Promise<void> {
    const doc = this.contentEl.ownerDocument || document;

    // 1. Inject design tokens (idempotent)
    loadThemeTokens(doc);

    // 2. Inject component styles (idempotent, calls loadThemeTokens internally)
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

    // 2b. Initialize model management
    const homeDir = process.env.HOME || process.env.USERPROFILE || '';
    this.modelManager = new ModelManager(homeDir);
    this.modelPanel = new ModelPanel();
    injectModelPanelStyles(doc);

    // 2c. Initialize skill & memory management
    this.skillManager = new SkillManager(homeDir, this.options.enabledSkills || []);
    this.memoryManager = new MemoryManager(homeDir);

    // 3. TopBar (existing)
    this.renderTopBar();

    // 3b. Init model panel callbacks (after renderTopBar creates modelIndicatorBtn)
    this.initModelPanel();

    // 4. TabBar (existing)
    this.renderTabBar();

    // 5. ContextSection (new — between TabBar and ChatArea)
    this.renderContextSection();

    // 6. ChatArea (existing surface with per-tab containers)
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

    // 7. InputZone (new — view-level input with /, @, and capability popups)
    this.renderInputZone();

    // 8. Register workspace events for context-aware features
    this.registerWorkspaceEvents();
  }

  async onClose(): Promise<void> {
    // Save DOM content and detach sessions (SDK persists session data automatically)
    const currentInputValue = this.inputManager?.inputElement.value ?? '';
    for (const tab of this.tabs) {
      savedTabsContent.set(tab.id, {
        messagesHtml: tab.messagesEl.innerHTML,
        inputValue: currentInputValue,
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

    // Cleanup new modules (C11)
    // Note: workspace event listener is auto-cleaned by registerEvent()
    this.inputManager?.dispose();
    this.inputManager = null;
    this.skillsPanel = null;
    this.workflowsPanel = null;
    this.memoryPanel = null;
    this.noteTypeDetector = null;
    this.quickActions = null;
    this.contextSectionEl = null;
    this.skillsPopupEl = null;
    this.workflowsPopupEl = null;
    this.memoryPopupEl = null;
    this.activeCapPopup = null;
    this.modelManager = null;
    this.modelPanel?.close();
    this.modelPanel = null;
    this.activeModelConfig = null;
    this.modelIndicatorBtn = null;
    this.skillManager = null;
    this.memoryManager = null;
  }

  // ─── Tab Bar Rendering ───

  private renderTabBar(): void {
    this.tabBarEl = this.contentEl.createDiv({ cls: "ui-mode-tab-bar" });
    this.tabButtonsContainer = this.tabBarEl.createDiv({ cls: "ui-mode-tab-buttons" });

    const actions = this.tabBarEl.createDiv({ cls: "ui-mode-tab-actions" });

    const addBtn = actions.createEl("button", { text: "+", cls: "ui-mode-tab-add" });
    addBtn.addEventListener("click", () => this.addUITab(this.options.cwd));
  }

  // ─── TopBar Rendering ───

  private renderTopBar(): void {
    const topBar = this.contentEl.createDiv({ cls: "top-bar" });

    // Agent badge: signal dot + name
    const badge = topBar.createEl("a", { cls: "agent-badge" });
    this.topBarSignalDotEl = badge.createSpan({ cls: "signal-dot" });
    badge.createSpan({ text: "Claude" });

    // Mode switcher
    const switcher = topBar.createDiv({ cls: "mode-switcher" });
    const dialogBtn = switcher.createEl("button", { text: "对话", cls: "mode-btn active" });
    const terminalBtn = switcher.createEl("button", { text: "终端", cls: "mode-btn" });
    terminalBtn.addEventListener("click", () => this.switchToTerminal());

    // Actions: Model | History | Commands | workspace | theme | settings
    const actions = topBar.createDiv({ cls: "top-bar-actions" });

    // Model indicator button
    this.modelIndicatorBtn = actions.createEl("button", { cls: "model-indicator-btn" });
    this.updateModelIndicator();
    this.modelIndicatorBtn.addEventListener("click", () => this.toggleModelPanel());

    // History button
    const historyBtn = actions.createEl("button", { cls: "icon-btn" });
    historyBtn.title = "历史会话";
    historyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    historyBtn.addEventListener("click", () => { this.toggleHistoryPanel().catch(console.error); });

    // Commands button
    const commandsBtn = actions.createEl("button", { cls: "icon-btn" });
    commandsBtn.title = "命令列表";
    commandsBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`;
    commandsBtn.addEventListener("click", () => { this.toggleCommandsPanel(); });

    // Workspace (cwd) button
    const cwdBtn = actions.createEl("button", { cls: "icon-btn" });
    cwdBtn.title = this.options.cwd || "workspace";
    cwdBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
    this.cwdBtnEl = cwdBtn;
    cwdBtn.addEventListener("click", () => {
      const adapter = this.app.vault.adapter;
      const vaultRoot = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "";
      const modal = new DirSuggestModal(
        this.app, this.options.cwd, vaultRoot,
        (chosenPath: string) => { this.addUITab(chosenPath); }
      );
      modal.open();
    });

    // Theme toggle
    const themeBtn = actions.createEl("button", { cls: "icon-btn" });
    themeBtn.title = "切换主题";
    themeBtn.textContent = "☾";
    themeBtn.addEventListener("click", () => {
      const html = document.documentElement;
      html.classList.toggle("light");
      themeBtn.textContent = html.classList.contains("light") ? "☀" : "☾";
    });
    const html = document.documentElement;
    themeBtn.textContent = html.classList.contains("light") ? "☀" : "☾";

    // Settings
    const settingsBtn = actions.createEl("button", { cls: "icon-btn" });
    settingsBtn.title = "设置";
    settingsBtn.innerHTML = svgSettings();
    settingsBtn.addEventListener("click", () => {
      (this.app as any).setting.open();
      (this.app as any).setting.openTabById("obsidian-ai-terminal");
    });
  }

  private switchToTerminal(): void {
    const activeTab = this.getActiveTab();
    const entry = activeTab
      ? this.registry.getEntry<UISessionEntry>(activeTab.id)
      : undefined;
    const sessionId = entry?.sessionId;
    this.leaf.setViewState({
      type: TERMINAL_VIEW_TYPE,
      state: sessionId ? { sessionId } : {},
    });
  }

  // ─── Context Section (C11) ───

  private renderContextSection(): void {
    this.contextSectionEl = this.contentEl.createDiv({ cls: 'context-section' });
    this.contextSectionEl.style.display = 'none';

    this.noteTypeDetector = new NoteTypeDetector(this.app);
    this.quickActions = new QuickActions(this.contextSectionEl);

    this.quickActions.onAction((action) => {
      const activeTab = this.getActiveTab();
      if (activeTab) {
        activeTab.inputEl.value = action.prompt;
        this.handleSend(activeTab);
      }
    });

    this.noteTypeDetector.onContextChange((ctx) => {
      if (ctx) {
        this.contextSectionEl!.style.display = '';
        this.quickActions!.update(ctx);
      } else {
        this.contextSectionEl!.style.display = 'none';
      }
    });
  }

  // ─── Input Zone (C11) ───

  private renderInputZone(): void {
    const containerEl = this.contentEl.createDiv({ cls: 'input-zone' });

    // Capability popup container (positioned absolutely above input)
    const popupContainer = containerEl.createDiv({ cls: 'cap-popup-container' });
    popupContainer.style.position = 'relative';

    // Skills popup
    this.skillsPopupEl = popupContainer.createDiv({ cls: 'cap-popup' });
    this.skillsPanel = new SkillsPanel(this.skillsPopupEl);
    this.skillsPanel.onToggle((id, enabled) => {
      // 1. Update skill manager state
      const names = new Set(this.skillManager?.getEnabledNames() ?? []);
      if (enabled) names.add(id); else names.delete(id);
      this.skillManager?.setEnabled([...names]);

      // 2. Persist via settings callback
      this.options.onSkillsChange?.(this.skillManager?.getEnabledNames() ?? []);

      // 3. Update SDK provider — 通过 options.skills 传递给 Claude Code
      //    kill 当前查询，下次消息 start() 加载新技能列表
      const activeTab = this.getActiveTab();
      if (activeTab) {
        activeTab.client.setEnabledSkills(this.skillManager?.getEnabledNames() ?? []);
        const skill = this.skillManager?.getSkill(id);
        addSystemMessage(activeTab.messagesEl,
          enabled
            ? `技能「${skill?.name || id}」已启用`
            : `技能「${skill?.name || id}」已停用`
        );
        scrollToBottom(activeTab.messagesEl);
      }
    });

    // Workflows popup
    this.workflowsPopupEl = popupContainer.createDiv({ cls: 'cap-popup' });
    this.workflowsPanel = new WorkflowsPanel(this.workflowsPopupEl);
    this.workflowsPanel.onTrigger((id) => {
      const wf = DEFAULT_WORKFLOWS.find(w => w.id === id);
      if (wf) {
        const prompt = `请执行工作流「${wf.name}」: ${wf.commands.join(' → ')}`;
        const activeTab = this.getActiveTab();
        if (activeTab) {
          activeTab.inputEl.value = prompt;
          this.handleSend(activeTab);
        }
      }
      // Close popup after trigger
      if (this.activeCapPopup) this.toggleCapPopup(this.activeCapPopup);
    });

    // Memory popup
    this.memoryPopupEl = popupContainer.createDiv({ cls: 'cap-popup' });
    this.memoryPanel = new MemoryPanel(this.memoryPopupEl);
    this.memoryPanel.onAdd((label) => {
      const activeTab = this.getActiveTab();
      if (activeTab) {
        activeTab.inputEl.value = `/memory add "${label}"`;
        this.handleSend(activeTab);
      }
    });
    this.memoryPanel.onRemove((id) => {
      const entries = this.memoryManager?.listMemory() ?? [];
      const entry = entries.find(m => m.id === id);
      if (entry) {
        const activeTab = this.getActiveTab();
        if (activeTab) {
          const label = entry.name || entry.label || entry.id;
          activeTab.inputEl.value = `/memory remove "${label}"`;
          this.handleSend(activeTab);
        }
      }
    });

    // InputToolbar (capability panel trigger buttons)
    const toolbar = containerEl.createDiv({ cls: 'input-toolbar' });
    this.createToolBtn(toolbar, '技能', svgSkills(), 'skills');
    this.createToolBtn(toolbar, '工作流', svgWorkflow(), 'workflows');
    this.createToolBtn(toolbar, '记忆', svgMemory(), 'memory');

    // InputManager (handles textarea, send, / and @ triggers)
    this.inputManager = new InputManager(containerEl, this.app, {
      onSend: (text: string, mentions: FileMention[]) => {
        const activeTab = this.getActiveTab();
        if (activeTab) {
          // Prepend mention paths as context
          let message = text;
          if (mentions.length > 0) {
            const files = mentions.map(m => `@${m.path}`).join(' ');
            message = `${files} ${text}`;
          }
          this.inputManager!.inputElement.value = message;
          this.handleSend(activeTab);
        }
      },
      onSlashCommand: (_cmd) => {
        // 斜杠命令由 sendMessage() 中的 handleSlashCommand() 拦截处理
        // 不在此处自动发送——避免绕过拦截器
      },
      onEscape: () => {
        // Close capability popup if open
        if (this.activeCapPopup) this.toggleCapPopup(this.activeCapPopup);
      },
      onAbort: () => {
        this.abortCurrentTab();
      },
    });

    // Sync shared input/send references to all tabs
    const sharedInput = this.inputManager.inputElement;
    const sharedSend = this.inputManager.sendButton;
    for (const tab of this.tabs) {
      tab.inputEl = sharedInput;
      tab.sendBtn = sharedSend;
    }

    // Set initial working directory for @ file references
    const activeTab = this.getActiveTab();
    if (activeTab) {
      this.inputManager.setCwd(activeTab.cwd);
    }

    // Click outside closes capability popups
    this.registerDomEvent(document, 'click', (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (this.activeCapPopup && !target.closest('.cap-popup') && !target.closest('.tool-btn')) {
        this.toggleCapPopup(this.activeCapPopup);
      }
    });
  }

  private createToolBtn(parent: HTMLElement, label: string, icon: string, type: 'skills' | 'workflows' | 'memory'): void {
    const btn = parent.createEl('button', { cls: 'tool-btn' });
    btn.setAttribute('data-type', type);
    btn.innerHTML = icon + ' ' + label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleCapPopup(type);
    });
  }

  // ─── Capability Popup Toggle (C11) ───

  private toggleCapPopup(type: 'skills' | 'workflows' | 'memory'): void {
    const popups: Record<string, HTMLDivElement | null> = {
      skills: this.skillsPopupEl,
      workflows: this.workflowsPopupEl,
      memory: this.memoryPopupEl,
    };

    // Close other popups
    for (const [key, popup] of Object.entries(popups)) {
      if (key !== type) {
        popup?.classList.remove('show');
        const otherBtn = this.contentEl.querySelector(`.tool-btn[data-type="${key}"]`);
        otherBtn?.classList.remove('active');
      }
    }

    // Toggle target popup
    const targetPopup = popups[type];
    const isActive = targetPopup?.classList.contains('show');
    targetPopup?.classList.toggle('show', !isActive);
    const targetBtn = this.contentEl.querySelector(`.tool-btn[data-type="${type}"]`);
    targetBtn?.classList.toggle('active', !isActive);
    this.activeCapPopup = isActive ? null : type;

    // Render popup content on first open
    if (!isActive) {
      this.renderCapPopupContent(type);
    }
  }

  private renderCapPopupContent(type: 'skills' | 'workflows' | 'memory'): void {
    switch (type) {
      case 'skills': {
        const skills = this.skillManager?.listSkills() ?? [];
        this.skillsPanel?.renderPopup(this.skillsPopupEl!, skills);
        break;
      }
      case 'workflows':
        this.workflowsPanel?.renderPopup(this.workflowsPopupEl!, DEFAULT_WORKFLOWS);
        break;
      case 'memory': {
        const memory = this.memoryManager?.listMemory() ?? [];
        this.memoryPanel?.renderPopup(this.memoryPopupEl!, memory);
        break;
      }
    }
  }

  // ─── Workspace Events (C11) ───

  private registerWorkspaceEvents(): void {
    // Use Obsidian's registerEvent for automatic cleanup on view close
    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view && this.noteTypeDetector) {
          this.noteTypeDetector.detect(view);
        }
      })
    );

    // Document-level Escape handler for closing capability popups or aborting
    // (InputManager only catches Escape when textarea is focused)
    this.registerDomEvent(document, 'keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const activeTab = this.getActiveTab();
        if (activeTab?.isProcessing) {
          e.preventDefault();
          this.abortCurrentTab();
        } else if (this.activeCapPopup) {
          e.preventDefault();
          this.toggleCapPopup(this.activeCapPopup);
          this.inputManager?.focus();
        } else if (this.modelPanel?.isOpen) {
          e.preventDefault();
          this.modelPanel.close();
        }
      }
    });
  }

  // ─── Model Management ───

  private initModelPanel(): void {
    if (!this.modelManager || !this.modelPanel) return;

    // Load active model from settings
    const activeName = this.options.activeModelName || '';
    if (activeName) {
      const config = this.modelManager.getModel(activeName);
      if (config) {
        this.activeModelConfig = config;
        this.modelPanel.setActiveModel(activeName);
      }
    }

    // Model switch callback
    this.modelPanel.onModelSwitch((config) => {
      console.log(`[ui-mode] onModelSwitch: name=${config.name}, model=${config.ANTHROPIC_MODEL}, url=${config.ANTHROPIC_BASE_URL}, token=${(config.ANTHROPIC_AUTH_TOKEN || '').substring(0, 8)}...`);
      this.activeModelConfig = config;
      this.modelPanel?.setActiveModel(config.name);
      this.updateModelIndicator();
      this.options.onActiveModelChange?.(config.name);

      // 实时更新当前活跃 SDK 会话的模型配置
      const activeTab = this.getActiveTab();
      if (activeTab) {
        console.log(`[ui-mode] → updating active tab client (tab=${activeTab.id})`);
        activeTab.client.updateModelConfig(config);
        addSystemMessage(activeTab.messagesEl, `模型已切换至: ${config.name} (${config.ANTHROPIC_MODEL})`);
        scrollToBottom(activeTab.messagesEl);
      } else {
        console.log("[ui-mode] → no active tab to update");
      }
    });

    // Model save callback
    this.modelPanel.onModelSave((config) => {
      this.modelManager?.saveModel(config);
    });

    // Model delete callback
    this.modelPanel.onModelDelete((name) => {
      this.modelManager?.deleteModel(name);
      if (this.activeModelConfig?.name === name) {
        this.activeModelConfig = null;
        this.modelPanel?.setActiveModel('');
        this.updateModelIndicator();
        this.options.onActiveModelChange?.('');
      }
    });
  }

  private updateModelIndicator(): void {
    if (!this.modelIndicatorBtn) return;
    const name = this.activeModelConfig?.name;
    this.modelIndicatorBtn.textContent = name || '默认模型';
    this.modelIndicatorBtn.title = name
      ? `${name}: ${this.activeModelConfig?.ANTHROPIC_MODEL || ''}`
      : '点击选择模型';
  }

  private toggleModelPanel(): void {
    if (!this.modelManager || !this.modelPanel) return;
    const models = this.modelManager.listModels();
    this.modelPanel.toggle(this.contentEl, models);
  }

  // ─── Send helper for InputManager integration (C11) ───

  private handleSend(tab: UITab): void {
    const inputEl = this.inputManager?.inputElement;
    if (!inputEl) return;

    const text = inputEl.value.trim();
    if (!text) return;

    if (tab.isProcessing) {
      // Queue or ignore when processing
      if (tab.messageQueue.length >= 3) {
        addSystemMessage(tab.messagesEl, '排队已满（最多3条），请等候');
        return;
      }
      tab.messageQueue.push(text);
      addUserMessage(tab.messagesEl, text);
      inputEl.value = '';
      inputEl.style.height = 'auto';
      addSystemMessage(tab.messagesEl, `消息已排队 (${tab.messageQueue.length}/3)`);
      return;
    }
    this.sendMessage();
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

    // Messages container
    const messagesEl = containerEl.createDiv({ cls: "ui-mode-messages" });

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
      inputEl: null as unknown as HTMLTextAreaElement, // synced by InputManager after creation
      sendBtn: null as unknown as HTMLButtonElement,   // synced by InputManager after creation
      headerStatusEl: null,
      headerCwdEl: null,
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
      _lastToolRowEl: null,
      _lastThinkingBodyEl: null,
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
    const entry = this.registry.createUI(id, cwd, this.options.pluginDir, callbacks, this.options.permissionMode, this.activeModelConfig ?? undefined, this.skillManager?.getEnabledNames());
    if (this.options.systemRules) entry.client.setSystemRules(this.options.systemRules);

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
        this.inputManager?.setSendEnabled(true);
        addSystemMessage(tab.messagesEl, `${this.options.toolName} 就绪，输入消息开始对话`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[ui-mode] addUITab start error:", message);
      addSystemMessage(tab.messagesEl, `启动失败: ${message}`);
      this.inputManager?.setSendEnabled(false);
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
      if (this.inputManager) this.inputManager.inputElement.value = saved.inputValue;
      scrollToBottom(tab.messagesEl);
    } else if (saved && !entry.client.running) {
      // Old session was reset — clear saved content to prevent phantom messages
      savedTabsContent.delete(id);
    } else {
      addSystemMessage(tab.messagesEl, "会话已恢复");
    }

    // Already connected session — enable send button and update status
    this.inputManager?.setSendEnabled(true);
    if (entry.client.running) {
      this.topBarSignalDotEl?.addClass("connected");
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
    this.inputManager?.focus();

    // Update cwd button tooltip and @ file scope to reflect active tab's working directory
    if (this.cwdBtnEl) {
      this.cwdBtnEl.title = tab.cwd;
    }
    this.inputManager?.setCwd(tab.cwd);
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
    const entry = this.registry.createUI(id, newCwd, this.options.pluginDir, callbacks, this.options.permissionMode, this.activeModelConfig ?? undefined, this.skillManager?.getEnabledNames());
    if (this.options.systemRules) entry.client.setSystemRules(this.options.systemRules);

    // Build new DOM
    const newTab = this.buildTab(id, newCwd, entry.client);
    newTab.cwd = newCwd;
    this.tabs[idx] = newTab;

    // Restore conversation history
    newTab.messagesEl.innerHTML = savedHtml;
    addSystemMessage(newTab.messagesEl, `工作目录已切换至: ${newCwd}`);
    scrollToBottom(newTab.messagesEl);

    // Ready for user input — don't auto-start the model
    this.inputManager?.setSendEnabled(true);
    this.topBarSignalDotEl?.addClass("connected");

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
    if (!tab || !this.inputManager) return;

    const inputEl = this.inputManager.inputElement;
    const text = inputEl.value.trim();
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
      inputEl.value = "";
      inputEl.style.height = "auto";
      addSystemMessage(tab.messagesEl, `消息已排队 (${tab.messageQueue.length}/3)`);
      return;
    }

    addUserMessage(tab.messagesEl, text);
    inputEl.value = "";
    inputEl.style.height = "auto";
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
    if (!tab || !this.inputManager) return;
    if (tab.isProcessing) {
      if (this.inputManager.inputElement.value.trim()) {
        this.sendMessage();
      } else {
        this.abortCurrentTab();
      }
    } else {
      this.sendMessage();
    }
  }

  private updateSendBtnState(tab: UITab): void {
    if (!this.inputManager) return;
    this.inputManager.setStopMode(tab.isProcessing);
  }

  private abortCurrentTab(): void {
    const tab = this.getActiveTab();
    if (!tab) return;
    if (!tab.isProcessing) return;
    tab.client.kill();
    tab.messageQueue = [];
    this.resetTabToIdle(tab, "已终止回复");
    this.inputManager?.focus();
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
    const turnStr = tab.turnCount > 0 ? ` · #${tab.turnCount + 1}` : "";
    tab.statusBarEl.innerHTML = `<span class="ui-stream-status-spinner">${svgLoader()}</span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s${tokensStr}${turnStr})</span>`;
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
    this.topBarSignalDotEl?.addClass("connected");
    this.inputManager?.setSendEnabled(true);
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
          // Agentic loop: reset thinking/content refs for chronological order.
          // Keep compToolsRef — all tools share ONE immutable chain container.
          // currentToolRowRef persists so renderToolCall can find the active node.
          tab._lastThinkingBodyEl = tab.compThinkingRef.el;
          tab.compThinkingRef.el = null;
          tab.compContentRef.el = null;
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
              tab._lastThinkingBodyEl,
            );
            tab._lastThinkingBodyEl = null;  // consumed after first delta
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
        // 思考完成，移除流式光标
        tab.currentTurnEl
          ?.querySelectorAll(".ui-comp-thinking[data-active]")
          .forEach((el) => el.removeAttribute("data-active"));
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
          tab.currentToolRowRef.el.addClass("ui-tool-row-done");
          tab.currentToolRowRef.el.removeClass("processing");
          const cursor = tab.currentToolRowRef.el.querySelector(".cursor");
          if (cursor) (cursor as HTMLElement).style.display = "none";
          // 状态节点类名（带动画）
          if (item.is_error) {
            tab.currentToolRowRef.el.addClass("error");
          } else {
            tab.currentToolRowRef.el.addClass("success");
          }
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
      tab.lastCost = `$${cost.toFixed(4)} · ${event.duration_ms}ms`;
      addSystemMessage(
        tab.messagesEl,
        `完成 · ${tab.lastCost}`,
      );
    }
    this.inputManager?.setSendEnabled(true);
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
    this.topBarSignalDotEl?.removeClass("connected");
    tab.isProcessing = false;
    this.inputManager?.setSendEnabled(true);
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
    this.inputManager?.setSendEnabled(true);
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

    // Delete button
    const deleteBtn = item.createEl("button", { cls: "ui-mode-history-item-delete", text: "🗑" });
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.deleteSessionFromHistory(session, item);
    });

    // Click to resume
    item.addEventListener("click", () => {
      this.resumeFromHistory(session);
    });
  }

  private deleteSessionFromHistory(session: SDKSessionInfo, itemEl: HTMLElement): void {
    try {
      const fs = require("fs");
      const path = require("path");

      // Encode cwd to project dir name (same logic as SDK)
      const cwd = session.cwd || this.options.cwd;
      const projectDir = cwd.replace(/[^a-zA-Z0-9]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");

      // Find the project directory in ~/.claude/projects/
      const homeDir = process.env.HOME || process.env.USERPROFILE || "";
      const claudeProjectsDir = path.join(homeDir, ".claude", "projects");

      // Search for matching project dir (SDK encodes path separators as dashes)
      const encodedCwd = cwd.replace(/[\\/]/g, "-").replace(/^-|-$/g, "");
      let projectPath = "";

      if (fs.existsSync(claudeProjectsDir)) {
        const entries = fs.readdirSync(claudeProjectsDir);
        // Find the entry that matches the cwd encoding
        for (const entry of entries) {
          const entryPath = path.join(claudeProjectsDir, entry);
          if (!fs.statSync(entryPath).isDirectory()) continue;
          // Check if any JSONL file in this dir matches our sessionId
          const sessionFile = path.join(entryPath, `${session.sessionId}.jsonl`);
          if (fs.existsSync(sessionFile)) {
            projectPath = entryPath;
            break;
          }
        }
      }

      if (projectPath) {
        const sessionFile = path.join(projectPath, `${session.sessionId}.jsonl`);
        const sessionDir = path.join(projectPath, session.sessionId);

        if (fs.existsSync(sessionFile)) fs.unlinkSync(sessionFile);
        if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true });
      }

      // Remove from UI
      itemEl.remove();
    } catch (err) {
      console.error("[ui-mode] Failed to delete session:", err);
    }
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
          if (this.inputManager) {
            this.inputManager.inputElement.value = cmd + " ";
            this.inputManager.focus();
            this.inputManager.inputElement.dispatchEvent(new Event("input"));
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
