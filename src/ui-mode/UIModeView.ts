// UIModeView.ts — Multi-Tab Chat View
// Each tab has an independent ClaudeSDKProvider, message history, and UI state.
// Tab state is preserved across view transitions (UI ↔ CLI) via SessionRegistry.

import { FileSystemAdapter, ItemView, WorkspaceLeaf, MarkdownView } from "obsidian";
import * as fs from "fs";
import * as path from "path";
import { isPermissionError } from "../utils";
import { ClaudeSDKProvider } from "./ClaudeSDKProvider";
import { getSessionMessages } from "@anthropic-ai/claude-agent-sdk";
import { DirSuggestModal } from "../terminal/dir-suggest-modal";
import {
  STREAM_EVENT,
  type StreamEvent,
  type AssistantEvent,
  type ResultEvent,
  type SystemInitEvent,
  type ToolResultEvent,
  type DeniedToolCall,
  type FileMention,
  type CompactBoundaryEvent,
  type StatusEvent,
} from "./claude-types";
import { loadStyles } from "./ui-styles";
import { loadThemeTokens } from "./theme/tokens";
import { svgSettings, svgSkills, svgWorkflow } from "./ui-icons";
import { TERMINAL_VIEW_TYPE } from "../terminal/terminal-view";
import {
  addUserMessage,
  addSystemMessage,
  startAITurn,
  renderThinking,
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
  summarizeToolInputCompact,
  renderStatusWord,
  setThinkingActive,
  setThinkingScrollable,
  type TurnSlots,
} from "./ui-components";
import { renderMarkdown, renderMarkdownChunked, CHUNKED_THRESHOLD } from "./ui-markdown";
import { SessionRegistry } from "../core/session-registry";
import type { UISessionEntry, SessionMeta } from "../core/session-registry";
import { InputManager } from "./input/InputManager";
import { SkillsPanel } from "./capabilities/SkillsPanel";
import { WorkflowsPanel, DEFAULT_WORKFLOWS } from "./capabilities/WorkflowsPanel";
import { NoteTypeDetector } from "./context/NoteTypeDetector";
import { QuickActions } from "./context/QuickActions";
import { ModelManager } from "./models/ModelManager";
import type { ModelConfig } from "./models/ModelManager";
import { ModelPanel, injectModelPanelStyles } from "./models/ModelPanel";
import { SkillManager } from "./models/SkillManager";
import { HistoryPanel, injectHistoryPanelStyles } from "./HistoryPanel";
import { startStatusTracking, updateStatusBar, clearStatusTracking } from "./StatusBar";
import { RenderScheduler } from "./RenderScheduler";
import { TurnLifecycle } from "./TurnLifecycle";
import {
  UI_MODE_VIEW_TYPE,
  type UIModeOptions,
  type UITab,
  type StreamingState,
  type SavedTabContent,
  savedTabsContent,
} from "./types";
export { UI_MODE_VIEW_TYPE };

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
`;

// ── UIModeView ──

/** Build timestamp — updates on each build, used to verify code version in UI. */
const BUILD_TS = "2026-05-19T13:15:00+08:00";

// Slash commands to hide from the menu — coding-related operations
// that are not relevant when using the AI terminal as a chat assistant.
const HIDDEN_SLASH_COMMANDS = new Set([
  "debug",
  "review",
  "init",
  "pr-comments",
  "add-dir",
  "agents",
]);

export class UIModeView extends ItemView {
  private options: UIModeOptions;
  private registry: SessionRegistry;
  private tabs: UITab[] = [];
  private activeTabId: string | null = null;
  private tabCounter = 0;

  // History panel
  private historyPanel!: HistoryPanel;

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
  private noteTypeDetector: NoteTypeDetector | null = null;
  private quickActions: QuickActions | null = null;
  private contextSectionEl: HTMLDivElement | null = null;
  private skillsPopupEl: HTMLDivElement | null = null;
  private workflowsPopupEl: HTMLDivElement | null = null;
  private activeCapPopup: 'skills' | 'workflows' | null = null;

  // Model management
  private modelManager: ModelManager | null = null;
  private modelPanel: ModelPanel | null = null;
  private activeModelConfig: ModelConfig | null = null;
  private modelIndicatorBtn: HTMLButtonElement | null = null;

  private skillManager: SkillManager | null = null;

  // rAF-batched render flush
  private renderScheduler!: RenderScheduler;
  // Turn lifecycle (result/error/exit/idle)
  private turnLifecycle!: TurnLifecycle;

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
    console.log("[ui-mode] BUILD_TS=" + BUILD_TS + " — verify this matches build time");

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
    injectHistoryPanelStyles(doc);

    // 2c. Initialize skill management
    this.skillManager = new SkillManager(homeDir, this.options.enabledSkills || []);

    // 2d. History panel
    this.historyPanel = new HistoryPanel(
      this.contentEl, this.app, this.options.cwd,
      this.registry.recentCwds || [],
      (cwd, sid) => this.addUITab(cwd, sid),
    );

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
    // Also handles plugin restart — restoredMetas from settings recreated here.
    const uiMetas = this.registry.list("ui");
    // Separate active (detached) sessions from cold-storage metas
    const activeMetas: SessionMeta[] = [];
    const coldMetas: SessionMeta[] = [];
    for (const meta of uiMetas) {
      if (this.registry.getEntry<UISessionEntry>(meta.id)) {
        activeMetas.push(meta);
      } else if (meta.sessionId) {
        coldMetas.push(meta);
      }
    }
    // Always reattach active detached sessions
    for (const meta of activeMetas) {
      const entry = this.registry.getEntry<UISessionEntry>(meta.id);
      if (entry) this.reattachUITab(entry);
    }
    // Restore at most 3 most recent cold-storage tabs
    coldMetas.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
    for (const meta of coldMetas.slice(0, 3)) {
      const callbacks = this.createTabCallbacks(meta.id);
      const entry = this.registry.createUI(meta.id, meta.cwd, this.options.pluginDir, callbacks, this.options.permissionMode, this.activeModelConfig ?? undefined, this.skillManager?.getEnabledNames());
      if (this.options.systemRules) entry.client.setSystemRules(this.options.systemRules);
      entry.client.setSessionId(meta.sessionId!);
      this.registry.updateUISessionId(meta.id, meta.sessionId!);
      this.reattachUITab(entry);
    }
    // All restored metas are now active sessions — clear to prevent zombie re-persistence
    this.registry.clearRestoredMetas();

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

    // 6b. Render scheduler (needs getTab after tabs are set up)
    this.renderScheduler = new RenderScheduler((id) => this.getTab(id));

    // 6c. Turn lifecycle (result/error/exit handling)
    this.turnLifecycle = new TurnLifecycle({
      getTab: (id) => this.getTab(id),
      updateSessionId: (tid, sid) => this.registry.updateUISessionId(tid, sid),
      setSendEnabled: (enabled) => this.inputManager?.setSendEnabled(enabled),
      updateSendBtnState: (tab) => this.updateSendBtnState(tab),
      removeConnectedSignal: () => this.topBarSignalDotEl?.removeClass("connected"),
      drainMessageQueue: (tab) => this.drainMessageQueue(tab),
    });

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
    this.historyPanel.close();

    // Cleanup new modules (C11)
    // Note: workspace event listener is auto-cleaned by registerEvent()
    this.inputManager?.dispose();
    this.inputManager = null;
    this.skillsPanel = null;
    this.workflowsPanel = null;
    this.noteTypeDetector = null;
    this.quickActions = null;
    this.contextSectionEl = null;
    this.skillsPopupEl = null;
    this.workflowsPopupEl = null;
    this.activeCapPopup = null;
    this.modelManager = null;
    this.modelPanel?.close();
    this.modelPanel = null;
    this.activeModelConfig = null;
    this.modelIndicatorBtn = null;
    this.skillManager = null;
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

    // Actions: Model | History | workspace | theme | settings
    const actions = topBar.createDiv({ cls: "top-bar-actions" });

    // Model indicator button
    this.modelIndicatorBtn = actions.createEl("button", { cls: "model-indicator-btn" });
    this.updateModelIndicator();
    this.modelIndicatorBtn.addEventListener("click", () => this.toggleModelPanel());

    // History button
    const historyBtn = actions.createEl("button", { cls: "icon-btn" });
    historyBtn.title = "历史会话";
    historyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    historyBtn.addEventListener("click", () => { this.historyPanel.toggle().catch(console.error); });

    // Workspace (cwd) button
    const cwdBtn = actions.createEl("button", { cls: "icon-btn" });
    cwdBtn.title = this.options.cwd || "workspace";
    cwdBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
    this.cwdBtnEl = cwdBtn;
    cwdBtn.addEventListener("click", () => {
      const adapter = this.app.vault.adapter;
      const vaultRoot = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "";
      const modal = new DirSuggestModal(
        this.app, vaultRoot,
        (chosenPath: string) => { this.addUITab(chosenPath); },
        this.registry.recentCwds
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

    // Build version tag — visible proof of which build is loaded
    const buildTag = topBar.createSpan({ cls: "build-ts-tag", text: BUILD_TS.slice(11, 19) });
    buildTag.title = "Build: " + BUILD_TS;
    buildTag.style.cssText = "font-size:9px;color:var(--text-faint);margin-left:8px;opacity:0.5";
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

    // InputToolbar (capability panel trigger buttons)
    const toolbar = containerEl.createDiv({ cls: 'input-toolbar' });
    this.createToolBtn(toolbar, '技能', svgSkills(), 'skills');
    this.createToolBtn(toolbar, '工作流', svgWorkflow(), 'workflows');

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
      onSlashCommand: (cmd) => {
        if (!this.inputManager) return;
        this.inputManager.inputElement.value = `/${cmd.label} `;
        this.inputManager.inputElement.focus();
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

  private createToolBtn(parent: HTMLElement, label: string, icon: string, type: 'skills' | 'workflows'): void {
    const btn = parent.createEl('button', { cls: 'tool-btn' });
    btn.setAttribute('data-type', type);
    btn.innerHTML = icon + ' ' + label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleCapPopup(type);
    });
  }

  // ─── Capability Popup Toggle (C11) ───

  private toggleCapPopup(type: 'skills' | 'workflows'): void {
    const popups: Record<string, HTMLDivElement | null> = {
      skills: this.skillsPopupEl,
      workflows: this.workflowsPopupEl,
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

  private renderCapPopupContent(type: 'skills' | 'workflows'): void {
    switch (type) {
      case 'skills': {
        const skills = this.skillManager?.listSkills() ?? [];
        this.skillsPanel?.renderPopup(this.skillsPopupEl!, skills);
        break;
      }
      case 'workflows':
        this.workflowsPanel?.renderPopup(this.workflowsPopupEl!, DEFAULT_WORKFLOWS);
        break;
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
      turnSlots: null,
      currentToolRowEl: null,
      compContentRef: { el: null },
      messageStartTime: 0,
      statusTimer: null,
      currentOutputTokens: 0,
      isThinking: false,
      wordRotator: null,
      wordIndex: 0,
      lastCost: "",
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

    // Start or restore session
    try {
      if (resumeSessionId) {
        // Load past messages as static HTML — no SDK query, no AI generation
        this.restoreSessionMessages(tab, cwd, resumeSessionId).then(() => {
          entry.client.setSessionId(resumeSessionId);
          this.registry.updateUISessionId(id, resumeSessionId);
          this.inputManager?.setSendEnabled(true);
          scrollToBottom(tab.messagesEl);
        }).catch((err) => {
          console.error("[ui-mode] restoreSessionMessages error:", err);
          addSystemMessage(tab.messagesEl, "恢复会话消息失败，但仍可继续对话");
          entry.client.setSessionId(resumeSessionId);
          this.registry.updateUISessionId(id, resumeSessionId);
          this.inputManager?.setSendEnabled(true);
        });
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

  /** Load past session messages from disk and render as static HTML. No AI generation. */
  private async restoreSessionMessages(tab: UITab, cwd: string, sessionId: string): Promise<void> {
    const messages = await getSessionMessages(sessionId, {
      dir: cwd,
    });
    // Render pre-compaction snapshot if available
    const hasSnapshot = this.renderSnapshot(tab.id, tab.messagesEl);

    if (!messages || messages.length === 0) {
      if (!hasSnapshot) addSystemMessage(tab.messagesEl, "会话已恢复（无历史消息）");
      return;
    }
    let userCount = 0, assistantCount = 0, systemCount = 0;
    for (const msg of messages) {
      if (msg.type === "user") {
        const text = typeof (msg.message as any)?.content === "string"
          ? (msg.message as any).content
          : this.extractMessageText(msg.message);
        if (text) { addUserMessage(tab.messagesEl, text); userCount++; }
      } else if (msg.type === "assistant") {
        if (this.renderAssistantBlocks(msg.message, tab.messagesEl)) {
          assistantCount++;
        }
      } else if (msg.type === "system") {
        const text = this.extractMessageText(msg.message);
        if (text) { addSystemMessage(tab.messagesEl, text); systemCount++; }
      }
    }
    const parts: string[] = [];
    if (userCount) parts.push(`${userCount} 条用户`);
    if (assistantCount) parts.push(`${assistantCount} 条 AI`);
    if (systemCount) parts.push(`${systemCount} 条系统`);
    const summary = parts.length > 0 ? parts.join("，") : `${messages.length} 条`;
    addSystemMessage(tab.messagesEl, `会话已恢复 · ${summary}消息`);
  }

  /** Extract display text from a message object. */
  private extractMessageText(message: unknown): string {
    if (!message || typeof message !== "object") return "";
    const m = message as Record<string, unknown>;
    if (typeof m.content === "string") return m.content;
    if (Array.isArray(m.content)) {
      return (m.content as Array<Record<string, unknown>>)
        .filter((b) => b.type === "text")
        .map((b) => String(b.text || ""))
        .join("\n");
    }
    return "";
  }

  /** Render an assistant message into messagesEl — text blocks only, no tool cards.
   *  Restored view is for reading, not replaying tool calls. Returns true if rendered. */
  private renderAssistantBlocks(message: unknown, messagesEl: HTMLElement): boolean {
    if (!message || typeof message !== "object") return false;
    const m = message as Record<string, unknown>;
    const text = this.extractTextOnly(m.content);
    if (!text) return false;

    const turnEl = messagesEl.createDiv({ cls: "ui-ai-turn" });
    const contentDiv = turnEl.createDiv({ cls: "ui-comp ui-comp-content", text: "" });
    if (text.length < CHUNKED_THRESHOLD) {
      contentDiv.innerHTML = renderMarkdown(text);
    } else {
      renderMarkdownChunked(text, (html) => {
        if (contentDiv.isConnected) contentDiv.innerHTML = html;
      });
    }
    return true;
  }

  /** Pull only text content from a message — strip tool_use, thinking, and XML noise. */
  private extractTextOnly(content: unknown): string {
    if (!content) return "";
    // String content
    if (typeof content === "string") return this.stripXmlNoise(content);
    // Array of content blocks
    if (Array.isArray(content)) {
      const parts: string[] = [];
      for (const block of content as Array<Record<string, unknown>>) {
        if (block.type === "text" && typeof block.text === "string") {
          const cleaned = this.stripXmlNoise(block.text);
          if (cleaned) parts.push(cleaned);
        }
        // Skip tool_use, thinking, tool_result blocks
      }
      return parts.join("\n\n");
    }
    return "";
  }

  /** Strip all XML tags and JSON blobs from restored text. */
  private stripXmlNoise(text: string): string {
    let s = text;
    // Remove multi-line XML blocks
    s = s.replace(/<(\w[-\w]*)[^>]*>[\s\S]*?<\/\1>/gi, "");
    // Remove self-closing XML tags
    s = s.replace(/<(\w[-\w]*)[^>]*\/>/gi, "");
    // Remove JSON code blocks (tool input/output dumps)
    s = s.replace(/```json[\s\S]*?```/gi, "");
    // Collapse 3+ blank lines → 2
    s = s.replace(/\n{3,}/g, "\n\n").trim();
    return s;
  }

  // ─── Compaction Snapshot ───

  private getSnapshotDir(): string {
    return path.join(this.options.pluginDir, "snapshots");
  }

  private saveCompactionSnapshot(tab: UITab): void {
    try {
      const dir = this.getSnapshotDir();
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${tab.id}.html`);
      fs.writeFileSync(file, tab.messagesEl.innerHTML, "utf-8");
    } catch (err) {
      console.error("[ui-mode] saveCompactionSnapshot error:", err);
    }
  }

  private renderCompactionDivider(messagesEl: HTMLElement): void {
    const divider = messagesEl.createDiv({ cls: "ui-compaction-divider" });
    divider.createSpan({ text: "以上对话已压缩", cls: "ui-compaction-divider-text" });
  }

  /** Returns true if a snapshot was found and rendered. */
  private renderSnapshot(tabId: string, messagesEl: HTMLElement): boolean {
    try {
      const file = path.join(this.getSnapshotDir(), `${tabId}.html`);
      if (!fs.existsSync(file)) return false;
      const html = fs.readFileSync(file, "utf-8");
      if (!html.trim()) return false;
      const wrapper = messagesEl.createDiv({ cls: "ui-snapshot" });
      wrapper.innerHTML = html;
      this.renderCompactionDivider(messagesEl);
      return true;
    } catch (err) {
      console.error("[ui-mode] renderSnapshot error:", err);
      return false;
    }
  }

  private reattachUITab(entry: UISessionEntry): string {
    const id = entry.id;

    // Prevent duplicate tab DOM entries (e.g., onOpen called twice)
    if (this.tabs.some(t => t.id === id)) return id;

    const cwd = entry.cwd;

    // Rebind callbacks without resetting session state
    const callbacks = this.createTabCallbacks(id);
    entry.client.reattach(callbacks);

    // Build DOM
    const tab = this.buildTab(id, cwd, entry.client);
    tab.title = this.folderName(cwd);
    tab.tabBtnEl.querySelector(".ui-mode-tab-label")!.textContent = tab.title;

    // Restore conversation history from SDK persistence
    if (entry.sessionId) {
      this.restoreSessionMessages(tab, cwd, entry.sessionId).then(() => {
        scrollToBottom(tab.messagesEl);
      }).catch((err) => {
        console.error("[ui-mode] reattach restore error:", err);
        addSystemMessage(tab.messagesEl, "会话已恢复");
      });
    } else {
      addSystemMessage(tab.messagesEl, "会话已恢复");
    }

    this.inputManager?.setSendEnabled(true);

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
    clearStatusTracking(tab);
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
      onResult: (e: ResultEvent) => this.turnLifecycle.onResult(tabId, e),
      onError: (err: string) => this.turnLifecycle.onError(tabId, err),
      onExit: (code: number | null) => this.turnLifecycle.onExit(tabId, code),
      onCompactBoundary: (e: CompactBoundaryEvent) => this.onTabCompactBoundary(tabId, e),
      onStatus: (e: StatusEvent) => this.onTabStatus(tabId, e),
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
    this.turnLifecycle.autoTitleFromFirstMessage(tab, text);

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
    tab.messageStartTime = 0;  // 新消息重置累计计时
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
    this.turnLifecycle.resetToIdle(tab, "已终止回复");
    this.inputManager?.focus();
  }

  // ─── Tab Callbacks: Init ───

  private onTabInit(tabId: string, event: SystemInitEvent): void {
    const tab = this.getTab(tabId);
    if (!tab) return;

    this.registry.updateUISessionId(tabId, event.session_id);
    this.topBarSignalDotEl?.addClass("connected");
    this.inputManager?.setSendEnabled(true);
    tab.slashCommands = event.slash_commands ?? [];
    // Register SDK-provided slash commands in the menu, filtering out coding-related ones
    if (event.slash_commands) {
      const defs = event.slash_commands
        .filter((cmd) => !HIDDEN_SLASH_COMMANDS.has(cmd))
        .map((cmd) => ({
          id: cmd, label: cmd, description: "", category: "system" as const,
        }));
      this.inputManager?.registerSlashCommands(defs);
    }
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

    switch (event.event.type) {
      case STREAM_EVENT.MESSAGE_START:       this._handleMessageStart(tab); break;
      case STREAM_EVENT.CONTENT_BLOCK_START: this._handleContentBlockStart(tab, event.event); break;
      case STREAM_EVENT.CONTENT_BLOCK_DELTA: this._handleContentBlockDelta(tab, event.event); break;
      case STREAM_EVENT.CONTENT_BLOCK_STOP:  break;
      case STREAM_EVENT.MESSAGE_DELTA:       this._handleMessageDelta(tab, event.event); break;
      case STREAM_EVENT.MESSAGE_STOP:        this._handleMessageStop(tab); break;
    }
  }

  private _handleMessageStart(tab: UITab): void {
    this.renderScheduler.cancelAll(tab.id);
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
      tab.turnSlots = { chainEl: null, statusEl: null, thinkingBodyEl: null };
      tab.currentTurnEl = startAITurn(tab.messagesEl, this.options.toolName, tab.turnSlots);
      tab.compContentRef.el = null;
      tab.currentToolRowEl = null;
    } else {
      tab.compContentRef.el = null;
    }
    setThinkingScrollable(tab.turnSlots?.thinkingBodyEl ?? null, false);
    startStatusTracking(tab);
  }

  private _handleContentBlockStart(
    tab: UITab,
    e: StreamEvent["event"] & { type: "content_block_start" }
  ): void {
    if (!tab.streamingState) return;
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
  }

  private _handleContentBlockDelta(
    tab: UITab,
    e: StreamEvent["event"] & { type: "content_block_delta" }
  ): void {
    if (!tab.streamingState) return;
    const delta = e.delta;
    if (!("type" in delta)) return;

    if (delta.type === "text_delta") {
      tab.streamingState.textContent += delta.text;
      this.renderScheduler.scheduleFlush(tab.id);
      tab.isThinking = false;
      scrollToBottom(tab.messagesEl);
    } else if (delta.type === "thinking_delta") {
      tab.streamingState.thinkingContent += delta.thinking;
      setThinkingActive(tab.turnSlots?.thinkingBodyEl ?? null, true);
      this.renderScheduler.scheduleFlush(tab.id);
      tab.isThinking = true;
      scrollToBottom(tab.messagesEl);
    } else if (delta.type === "input_json_delta") {
      tab.streamingState.toolInput += delta.partial_json;
      if (tab.turnSlots?.chainEl) {
        this.renderScheduler.scheduleToolCallFlush(tab.id);
      }
      scrollToBottom(tab.messagesEl);
    }
  }

  private _handleMessageDelta(
    tab: UITab,
    e: StreamEvent["event"] & { type: "message_delta" }
  ): void {
    const msgDelta = e as unknown as {
      delta: { stop_reason: string };
      usage: Record<string, unknown>;
    };
    if (msgDelta.delta?.stop_reason === "tool_use" && tab.currentToolRowEl) {
      this.renderScheduler.scheduleToolStatusFlush(tab.id);
      scrollToBottom(tab.messagesEl);
    }
    if (msgDelta.usage && typeof msgDelta.usage.output_tokens === "number") {
      tab.currentOutputTokens = msgDelta.usage.output_tokens;
      updateStatusBar(tab);
    }
  }

  private _handleMessageStop(tab: UITab): void {
    setThinkingActive(tab.turnSlots?.thinkingBodyEl ?? null, false);
    const finalText = tab.streamingState?.textContent;
    const finalThinking = tab.streamingState?.thinkingContent;
    tab.streamingState = null;
    if (!finalText && !finalThinking) return;
    const thinkingBody = tab.turnSlots?.thinkingBodyEl ?? null;
    setTimeout(() => {
      if (!tab.currentTurnEl) return;
      if (finalThinking) renderThinking(tab.currentTurnEl!, thinkingBody, finalThinking);
      if (finalText) renderContent(tab.compContentRef, tab.currentTurnEl!, finalText);
    }, 0);
  }

  private onTabAssistant(_tabId: string, _event: AssistantEvent): void {
    // Reserved for future use
  }

  private onTabCompactBoundary(tabId: string, event: CompactBoundaryEvent): void {
    const tab = this.getTab(tabId);
    if (!tab) return;
    const m = event.compact_metadata;
    const preK = (m.pre_tokens / 1000).toFixed(1);
    const postK = m.post_tokens != null ? (m.post_tokens / 1000).toFixed(1) : "?";
    const trigger = m.trigger === "manual" ? "手动" : "自动";
    addSystemMessage(tab.messagesEl, `上下文压缩完成 (${trigger}) · ${preK}K → ${postK}K tokens`);
    this.renderCompactionDivider(tab.messagesEl);

    // Compaction is a terminal operation — the SDK won't send a result event,
    // so we must reset processing state here. Otherwise isProcessing stays true
    // forever and subsequent messages get queued but never sent.
    removeWaitingIndicator(tab.messagesEl);
    finalizeAITurn(tab.currentTurnEl);
    tab.currentTurnEl = null;
    tab.compContentRef.el = null;
    tab.currentToolRowEl = null;
    tab.turnSlots = null;
    tab.isProcessing = false;
    tab.deniedTools = [];
    this.inputManager?.setSendEnabled(true);
    this.inputManager?.setStopMode(false);
    this.drainMessageQueue(tab);
  }

  private onTabStatus(tabId: string, event: StatusEvent): void {
    const tab = this.getTab(tabId);
    if (!tab) return;
    if (event.status === "compacting") {
      this.saveCompactionSnapshot(tab);
      addSystemMessage(tab.messagesEl, "正在压缩上下文…");
    } else if (event.compact_result === "failed" && event.compact_error) {
      const isSummaryError = event.compact_error.includes("Failed to generate conversation summary");
      if (isSummaryError) {
        addSystemMessage(tab.messagesEl, "上下文压缩失败：模型摘要生成异常。可尝试再次输入 /compact 重试。");
      } else {
        addSystemMessage(tab.messagesEl, `上下文压缩失败: ${event.compact_error}`);
      }
    }
  }

  // ─── Tab Callbacks: Tool Result ───

  private onTabToolResult(tabId: string, event: ToolResultEvent): void {
    const tab = this.getTab(tabId);
    if (!tab || !tab.currentTurnEl) return;

    for (const item of event.message.content) {
      if (item.type === "tool_result") {
        if (item.is_error && isPermissionError(item.content)) continue;

        // Defer ALL DOM mutations to rAF via the scheduler.
        // The toolName is resolved from the currentToolRowEl's data attribute at flush time.
        const toolName = tab.currentToolRowEl?.getAttribute("data-tool-name") || "";

        const fileResult = (
          event as unknown as {
            tool_use_result?: {
              file?: { filePath: string; numLines: number };
            };
          }
        ).tool_use_result?.file;

        this.renderScheduler.scheduleToolResultFlush(tabId, {
          toolName,
          isError: !!item.is_error,
          fileName: fileResult ? (fileResult.filePath.split(/[/\\]/).pop() || fileResult.filePath) : undefined,
          numLines: fileResult?.numLines || 0,
        });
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
      this.turnLifecycle.resetToIdle(tab, "所有工具请求已拒绝。");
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

  private drainMessageQueue(tab: UITab): void {
    if (tab.messageQueue.length === 0) return;
    const next = tab.messageQueue.shift()!;
    setTimeout(() => {
      tab.deniedTools = [];
      tab.turnActive = false;
      tab.messageStartTime = 0;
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

}
