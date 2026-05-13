// UIModeView.ts — 基于 ClaudeSDKProvider 的结构化聊天视图
// 三组件架构：思考 / 工具调用 / 内容输出 各自独立的可视化组件
// 内容输出以 Markdown 格式渲染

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
import { svgLock } from "./ui-icons";
import { escapeHtml } from "./ui-markdown";
import { SessionRegistry } from "../core/session-registry";

export const UI_MODE_VIEW_TYPE = "ai-terminal-ui-mode";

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

export class UIModeView extends ItemView {
  private options: UIModeOptions;
  private client: ClaudeSDKProvider;
  private streamingState: StreamingState | null = null;
  private _turnCount = 0;
  private _sessionId: string | null = null;
  private _isProcessing = false;
  private _turnActive = false;

  // 审批状态
  private _deniedTools: DeniedToolCall[] = [];

  // DOM
  private messagesContainer!: HTMLElement;
  private inputEl!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;
  private headerStatusEl!: HTMLElement;

  // AI turn — 三个独立组件（使用对象引用以传递给组件函数）
  private currentTurnEl: HTMLElement | null = null;
  private compThinkingRef = { el: null as HTMLElement | null };
  private compToolsRef = { el: null as HTMLElement | null };
  private compContentRef = { el: null as HTMLElement | null };
  private currentToolRowRef = { el: null as HTMLElement | null };

  // Streaming status bar
  private _messageStartTime = 0;
  private _statusTimer: number | null = null;
  private _wordRotator: number | null = null;
  private _currentOutputTokens = 0;
  private _isThinking = false;
  private _statusBarEl: HTMLElement | null = null;
  // 正常输出时的旋转动词
  private _outputWords = ["Photosynthesizing…", "Synthesizing…", "Computing…", "Reasoning…", "Analyzing…", "Processing…", "Brainstorming…"];
  // Thinking 状态下的旋转动词（更有内省感）
  private _thinkingWords = ["Contemplating…", "Pondering…", "Reflecting…", "Ruminating…", "Cogitating…", "Deliberating…", "Meditating…"];
  private _wordIndex = 0;

  constructor(leaf: WorkspaceLeaf, options: UIModeOptions) {
    super(leaf);
    this.options = options;

    this.client = new ClaudeSDKProvider(options.cwd, options.pluginDir, {
      onInit: (e) => this.onClientInit(e),
      onStreamEvent: (e) => this.onClientStreamEvent(e),
      onAssistant: (e) => this.onClientAssistant(e),
      onToolResult: (e) => this.onClientToolResult(e),
      onPermissionDenied: (tools) => this.onPermissionDenied(tools),
      onResult: (e) => this.onClientResult(e),
      onError: (err) => this.onClientError(err),
      onExit: (code) => this.onClientExit(code),
    });
  }

  getViewType(): string { return UI_MODE_VIEW_TYPE; }
  getDisplayText(): string { return `AI Chat (${this.options.toolName})`; }
  getIcon(): string { return "bot"; }

  async onOpen(): Promise<void> {
    loadStyles(this.contentEl.ownerDocument || document);
    this.contentEl.empty();
    this.contentEl.addClass("ai-terminal-ui-mode");

    this.renderHeader();
    this.messagesContainer = this.contentEl.createDiv({ cls: "ui-mode-messages" });
    this.renderInputArea();

    addSystemMessage(this.messagesContainer, "正在启动...");
    this.client.start();
  }

  async onClose(): Promise<void> {
    this.clearStatusTracking();
    this.client.dispose();
  }

  // ─── Header ───

  private renderHeader(): void {
    const header = this.contentEl.createDiv({ cls: "ui-mode-header" });
    const titleGroup = header.createDiv({ cls: "ui-mode-header-left" });
    titleGroup.createEl("span", { text: this.options.toolName, cls: "ui-mode-title" });
    this.headerStatusEl = titleGroup.createEl("span", { cls: "ui-mode-status", text: "connecting" });
    const toggleBtn = header.createEl("button", { text: "CLI", cls: "ui-mode-toggle" });
    toggleBtn.addEventListener("click", () => this.options.onSwitchToTerminal());
  }

  // ─── Input Area ───

  private renderInputArea(): void {
    const container = this.contentEl.createDiv({ cls: "ui-mode-input-container" });
    this.inputEl = container.createEl("textarea", {
      cls: "ui-mode-input",
      placeholder: `发送消息给 ${this.options.toolName}...`,
    });
    this.inputEl.addEventListener("input", () => {
      this.inputEl.style.height = "auto";
      this.inputEl.style.height = Math.min(200, this.inputEl.scrollHeight) + "px";
    });
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); this.sendMessage(); }
    });
    const actions = container.createDiv({ cls: "ui-mode-actions" });
    const shortcuts = actions.createDiv({ cls: "ui-mode-shortcuts" });
    ["/compact", "/clear", "/model"].forEach((cmd) => {
      const btn = shortcuts.createEl("button", { text: cmd, cls: "ui-mode-shortcut-btn" });
      btn.addEventListener("click", () => { this.inputEl.value = cmd + " "; this.inputEl.focus(); });
    });
    this.sendBtn = actions.createEl("button", { text: "发送", cls: "ui-mode-send-btn" });
    this.sendBtn.addEventListener("click", () => this.sendMessage());
    this.sendBtn.disabled = true;
  }

  // ─── Send ───

  private sendMessage(): void {
    const text = this.inputEl.value.trim();
    if (!text || this._isProcessing) return;
    addUserMessage(this.messagesContainer, text);
    this.inputEl.value = "";
    this.inputEl.style.height = "auto";
    this._isProcessing = true;
    this._turnActive = false;
    this._deniedTools = [];
    this.sendBtn.disabled = true;
    showWaitingIndicator(this.messagesContainer);
    this.client.sendMessage(text);
  }

  // ─── Streaming Status Bar ───

  private startStatusTracking(): void {
    this.clearStatusTracking();
    this._messageStartTime = Date.now();
    this._currentOutputTokens = 0;
    this._isThinking = false;
    this._wordIndex = 0;
    if (this.currentTurnEl) {
      this._statusBarEl = this.currentTurnEl.createDiv({ cls: "ui-stream-status" });
      this.updateStatusBar();
    }
    this._statusTimer = window.setInterval(() => this.updateStatusBar(), 1000);
    this._wordRotator = window.setInterval(() => {
      const list = this._isThinking ? this._thinkingWords : this._outputWords;
      this._wordIndex = (this._wordIndex + 1) % list.length;
      this.updateStatusBar();
    }, 2500);
  }

  private updateStatusBar(): void {
    if (!this._statusBarEl) return;
    const elapsed = Math.floor((Date.now() - this._messageStartTime) / 1000);
    const list = this._isThinking ? this._thinkingWords : this._outputWords;
    const word = list[this._wordIndex % list.length];
    const tokensStr = this._currentOutputTokens > 0 ? ` · ↓ ${this._currentOutputTokens} tokens` : "";
    this._statusBarEl.innerHTML = `<span class="ui-stream-status-spinner">${svgLoader()}</span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s${tokensStr})</span>`;
  }

  private clearStatusTracking(): void {
    if (this._statusTimer) { clearInterval(this._statusTimer); this._statusTimer = null; }
    if (this._wordRotator) { clearInterval(this._wordRotator); this._wordRotator = null; }
    if (this._statusBarEl) { this._statusBarEl.remove(); this._statusBarEl = null; }
  }

  // ─── Client Callbacks ───

  private onClientInit(event: SystemInitEvent): void {
    this._sessionId = event.session_id;
    this.headerStatusEl.textContent = "connected";
    this.headerStatusEl.addClass("ui-status-connected");
    this.sendBtn.disabled = false;
    if (this._turnCount === 0) {
      addSystemMessage(this.messagesContainer, `${this.options.toolName} 已就绪。模型: ${event.model}。输入消息开始对话。`);
    }
  }

  private onClientStreamEvent(event: StreamEvent): void {
    const e = event.event;
    switch (e.type) {
      case "message_start": {
        removeWaitingIndicator(this.messagesContainer);
        this.streamingState = {
          textContent: "", thinkingContent: "",
          currentBlockIndex: -1, currentBlockType: null,
          toolName: "", toolInput: "",
        };
        if (!this._turnActive) {
          this._turnActive = true;
          this.currentTurnEl = startAITurn(this.messagesContainer, this.options.toolName);
          this.compThinkingRef.el = null;
          this.compToolsRef.el = null;
          this.compContentRef.el = null;
          this.currentToolRowRef.el = null;
        } else {
          // agentic 循环内的新一轮：只重置单轮追踪，保留三大组件
          this.currentToolRowRef.el = null;
          this.currentTurnEl?.querySelectorAll(".ui-tool-status-running").forEach(el => el.remove());
        }
        this.startStatusTracking();
        break;
      }
      case "content_block_start": {
        if (!this.streamingState) break;
        this.streamingState.currentBlockIndex = e.index;
        const block = e.content_block;
        if ("type" in block) {
          this.streamingState.currentBlockType = block.type as StreamingState["currentBlockType"];
          if (block.type === "tool_use") {
            this.streamingState.toolName = (block as { name: string }).name;
            this.streamingState.toolInput = "";
          }
        }
        break;
      }
      case "content_block_delta": {
        if (!this.streamingState) break;
        if (!this._statusBarEl) this.startStatusTracking();
        const delta = e.delta;
        if ("type" in delta) {
          if (delta.type === "text_delta") {
            this.streamingState.textContent += delta.text;
            renderContent(this.compContentRef, this.currentTurnEl!, this.streamingState.textContent);
            this._isThinking = false;
            this.updateStatusBar();
            scrollToBottom(this.messagesContainer);
          } else if (delta.type === "thinking_delta") {
            this.streamingState.thinkingContent += delta.thinking;
            renderThinking(this.currentTurnEl!, this.compThinkingRef, this.streamingState.thinkingContent);
            this._isThinking = true;
            this.updateStatusBar();
            scrollToBottom(this.messagesContainer);
          } else if (delta.type === "input_json_delta") {
            this.streamingState.toolInput += delta.partial_json;
            renderToolCall(this.currentTurnEl!, this.compToolsRef, this.streamingState.toolName, this.streamingState.toolInput, this.currentToolRowRef);
            scrollToBottom(this.messagesContainer);
          }
        }
        break;
      }
      case "content_block_stop": {
        break;
      }
      case "message_delta": {
        const msgDelta = e as unknown as { delta: { stop_reason: string }; usage: Record<string, unknown> };
        if (msgDelta.delta && "stop_reason" in msgDelta.delta) {
          const stopReason = msgDelta.delta.stop_reason;
          if (stopReason === "tool_use" && this.currentToolRowRef.el) {
            const status = this.currentToolRowRef.el.querySelector(".ui-tool-status");
            if (status) status.innerHTML = `<span class="ui-status-running">${svgLoader()}</span>`;
            scrollToBottom(this.messagesContainer);
          }
        }
        if (msgDelta.usage && typeof msgDelta.usage.output_tokens === "number") {
          this._currentOutputTokens = msgDelta.usage.output_tokens;
          this.updateStatusBar();
        }
        break;
      }
      case "message_stop": {
        this.currentTurnEl?.querySelectorAll(".ui-status-running").forEach(el => el.remove());
        this.streamingState = null;
        this.clearStatusTracking();
        break;
      }
    }
  }

  private onClientAssistant(_event: AssistantEvent): void {}

  private onClientToolResult(event: ToolResultEvent): void {
    if (!this.currentTurnEl) return;

    for (const item of event.message.content) {
      if (item.type === "tool_result") {
        if (item.is_error && isPermissionError(item.content)) continue;

        // 更新当前工具行的状态
        if (this.currentToolRowRef.el) {
          const status = this.currentToolRowRef.el.querySelector(".ui-tool-status");
          if (status) {
            if (item.is_error) {
              status.innerHTML = `<span class="ui-status-error">${svgXCircle()}</span>`;
            } else {
              status.innerHTML = `<span class="ui-status-done">${svgCheckCircle()}</span>`;
            }
          }
        }

        // 有文件结果时，在工具行下添加简短摘要
        const fileResult = (event as unknown as { tool_use_result?: { file?: { filePath: string; numLines: number } } }).tool_use_result?.file;
        if (fileResult && this.compToolsRef.el) {
          const fileName = fileResult.filePath.split(/[/\\]/).pop() || fileResult.filePath;
          const summary = this.compToolsRef.el.createDiv({ cls: "ui-tool-summary" });
          summary.innerHTML = `<span class="ui-tool-summary-name">${escapeHtml(fileName)}</span> <span class="ui-tool-summary-meta">${fileResult.numLines} lines</span>`;
        }
      }
    }
    scrollToBottom(this.messagesContainer);
  }

  // ─── Permission Denied ───

  private onPermissionDenied(deniedTools: DeniedToolCall[]): void {
    this._deniedTools.push(...deniedTools);
    for (const tool of deniedTools) {
      const parent = this.currentTurnEl || this.messagesContainer;
      renderApprovalCard(parent, tool, {
        onApprove: (t, c) => this.handleApprove(t, c),
        onReject: (t, c) => this.handleReject(t, c),
        onSupplement: (t, c) => this.handleSupplement(t, c),
      });
    }
    scrollToBottom(this.messagesContainer);
  }

  private handleApprove(tool: DeniedToolCall, card: HTMLElement): void {
    if (this.client.hasPendingApproval()) {
      card.addClass("ui-approval-approved");
      setCardStatus(card, "已允许，继续执行...");
      disableApprovalButtons(card);
      // 批量批准其他未处理的工具
      this.messagesContainer.querySelectorAll(".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)").forEach(el => {
        el.addClass("ui-approval-approved");
        setCardStatus(el as HTMLElement, "已包含在审批中");
        disableApprovalButtons(el as HTMLElement);
      });
      this.client.resolvePermission(true);
    }
  }

  private handleReject(tool: DeniedToolCall, card: HTMLElement): void {
    card.addClass("ui-approval-rejected");
    setCardStatus(card, "已拒绝");
    disableApprovalButtons(card);
    this._deniedTools = this._deniedTools.filter(t => t.toolUseId !== tool.toolUseId);
    if (this.client.hasPendingApproval()) {
      this.client.resolvePermission(false);
    }
    if (this._deniedTools.length === 0) {
      this.resetToIdle("所有工具请求已拒绝。");
    }
  }

  private handleSupplement(tool: DeniedToolCall, card: HTMLElement): void {
    const actionsEl = card.querySelector(".ui-approval-actions") as HTMLElement;
    if (!actionsEl) return;
    actionsEl.empty();
    const wrapper = actionsEl.createDiv({ cls: "ui-supplement-wrapper" });
    const input = wrapper.createEl("textarea", { cls: "ui-supplement-input", placeholder: "添加补充指令..." });
    const btnRow = wrapper.createDiv({ cls: "ui-supplement-btn-row" });
    const confirmBtn = btnRow.createEl("button", { cls: "ui-approval-btn ui-approval-approve", text: "确认发送" });
    const cancelBtn = btnRow.createEl("button", { cls: "ui-approval-btn ui-approval-reject", text: "取消" });
    confirmBtn.addEventListener("click", () => {
      const supplement = input.value.trim();
      card.addClass("ui-approval-approved");
      setCardStatus(card, "已允许");
      disableApprovalButtons(card);
      this.messagesContainer.querySelectorAll(".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)").forEach(el => {
        el.addClass("ui-approval-approved");
        setCardStatus(el as HTMLElement, "已包含在审批中");
        disableApprovalButtons(el as HTMLElement);
      });
      // 先批准权限
      if (this.client.hasPendingApproval()) {
        this.client.resolvePermission(true);
      }
      // 如果有补充内容，作为新消息发送
      if (supplement) {
        const msg = `用户允许并补充指令："${supplement}"。请按补充指令继续执行。`;
        addUserMessage(this.messagesContainer, msg);
        this.client.sendMessage(msg);
      }
    });
    cancelBtn.addEventListener("click", () => {
      createApprovalButtons(actionsEl, tool, card, {
        onApprove: (t, c) => this.handleApprove(t, c),
        onReject: (t, c) => this.handleReject(t, c),
        onSupplement: (t, c) => this.handleSupplement(t, c),
      });
    });
    input.focus();
  }

  // ─── Result / Error / Exit ───

  private onClientResult(event: ResultEvent): void {
    this.clearStatusTracking();
    removeWaitingIndicator(this.messagesContainer);
    this._turnCount++;
    this._turnActive = false;
    this._isProcessing = false;
    this._deniedTools = [];
    if (event.is_error) addSystemMessage(this.messagesContainer, `会话结束: ${event.subtype}`);
    finalizeAITurn(this.currentTurnEl);
    this.currentTurnEl = null;
    this.compThinkingRef.el = null;
    this.compToolsRef.el = null;
    this.compContentRef.el = null;
    this.currentToolRowRef.el = null;
    const cost = event.total_cost_usd;
    if (cost > 0) addSystemMessage(this.messagesContainer, `完成 · $${cost.toFixed(4)} · ${event.duration_ms}ms`);
    this.sendBtn.disabled = false;
  }

  private onClientError(error: string): void {
    addSystemMessage(this.messagesContainer, `错误: ${error}`);
    this.resetToIdle("");
  }

  private onClientExit(code: number | null): void {
    this.clearStatusTracking();
    this.headerStatusEl.textContent = "disconnected";
    this.headerStatusEl.removeClass("ui-status-connected");
    this._isProcessing = false;
    this.sendBtn.disabled = false;
  }

  private resetToIdle(message: string): void {
    this.clearStatusTracking();
    this._isProcessing = false;
    this._deniedTools = [];
    finalizeAITurn(this.currentTurnEl);
    this.currentTurnEl = null;
    this.compThinkingRef.el = null;
    this.compToolsRef.el = null;
    this.compContentRef.el = null;
    this.currentToolRowRef.el = null;
    this.sendBtn.disabled = false;
    if (message) addSystemMessage(this.messagesContainer, message);
  }
}
