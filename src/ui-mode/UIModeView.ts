// UIModeView.ts — 基于 ClaudeStreamClient 的结构化聊天视图
// 三组件架构：思考 / 工具调用 / 内容输出 各自独立的可视化组件
// 内容输出以 Markdown 格式渲染

import { ItemView, WorkspaceLeaf } from "obsidian";
import { isPermissionError } from "../utils";
import { ClaudeStreamClient } from "./ClaudeStreamClient";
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
  summarizeToolInput,
  summarizeToolInputCompact,
} from "./ui-components";
import { svgLock } from "./ui-icons";
import { escapeHtml } from "./ui-markdown";

export const UI_MODE_VIEW_TYPE = "ai-terminal-ui-mode";

interface UIModeOptions {
  toolName: string;
  cwd: string;
  onSwitchToTerminal: () => void;
}

interface StreamingState {
  textContent: string;
  thinkingContent: string;
  currentBlockIndex: number;
  currentBlockType: "text" | "thinking" | "tool_use" | null;
  toolName: string;
  toolInput: string;
}

type ApprovalState = "idle" | "processing" | "pending_approval" | "reexecuting";

export class UIModeView extends ItemView {
  private options: UIModeOptions;
  private client: ClaudeStreamClient;
  private streamingState: StreamingState | null = null;
  private _turnCount = 0;
  private _sessionId: string | null = null;
  private _isProcessing = false;
  private _turnActive = false;

  // 审批状态
  private _approvalState: ApprovalState = "idle";
  private _deniedTools: DeniedToolCall[] = [];
  private _lastDeniedSessionId: string | null = null;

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
  private _thinkingWords = ["Photosynthesizing…", "Pondering…", "Contemplating…", "Cogitating…", "Ruminating…", "Brainstorming…", "Analyzing…", "Synthesizing…", "Processing…", "Computing…", "Reasoning…", "Reflecting…"];
  private _thinkingWordIndex = 0;

  constructor(leaf: WorkspaceLeaf, options: UIModeOptions) {
    super(leaf);
    this.options = options;

    this.client = new ClaudeStreamClient(options.cwd, {
      onInit: (e) => this.onClientInit(e),
      onStreamEvent: (e) => this.onClientStreamEvent(e),
      onAssistant: (e) => this.onClientAssistant(e),
      onToolResult: (e) => this.onClientToolResult(e),
      onPermissionDenied: (tools) => this.onPermissionDenied(tools),
      onResult: (e) => this.onClientResult(e),
      onError: (err) => this.onClientError(err),
      onExit: (code) => this.onClientExit(code),
    }, "ask-user");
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

    addSystemMessage(this.messagesContainer, "\u6B63\u5728\u542F\u52A8...");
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
      placeholder: `\u53D1\u9001\u6D88\u606F\u7ED9 ${this.options.toolName}...`,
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
    this.sendBtn = actions.createEl("button", { text: "\u53D1\u9001", cls: "ui-mode-send-btn" });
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
    this._approvalState = "processing";
    this._deniedTools = [];
    this.sendBtn.disabled = true;
    showWaitingIndicator(this.messagesContainer);
    if (this._sessionId && this._turnCount > 0) {
      this.client.resume(this._sessionId);
      this.client.sendMessage(text);
      this.client.endInput();
    } else {
      this.client.sendMessage(text);
      this.client.endInput();
    }
  }

  // ─── Streaming Status Bar ───

  private startStatusTracking(): void {
    this.clearStatusTracking();
    this._messageStartTime = Date.now();
    this._currentOutputTokens = 0;
    this._isThinking = false;
    this._thinkingWordIndex = 0;
    if (this.currentTurnEl) {
      this._statusBarEl = this.currentTurnEl.createDiv({ cls: "ui-stream-status" });
      this.updateStatusBar();
    }
    this._statusTimer = window.setInterval(() => this.updateStatusBar(), 1000);
    this._wordRotator = window.setInterval(() => {
      this._thinkingWordIndex = (this._thinkingWordIndex + 1) % this._thinkingWords.length;
      this.updateStatusBar();
    }, 2500);
  }

  private updateStatusBar(): void {
    if (!this._statusBarEl) return;
    const elapsed = Math.floor((Date.now() - this._messageStartTime) / 1000);
    const word = this._thinkingWords[this._thinkingWordIndex];
    const tokensStr = this._currentOutputTokens > 0 ? ` · ↓ ${this._currentOutputTokens} tokens` : "";
    const thinkingStr = this._isThinking ? " · thinking" : "";
    this._statusBarEl.innerHTML = `<span class="ui-stream-status-spinner">${svgLoader()}</span> <span class="ui-stream-status-word">${word}</span> <span class="ui-stream-status-meta">(${elapsed}s${tokensStr}${thinkingStr})</span>`;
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
      addSystemMessage(this.messagesContainer, `${this.options.toolName} \u5DF2\u5C31\u7EEA\u3002\u6A21\u578B: ${event.model}\u3002\u8F93\u5165\u6D88\u606F\u5F00\u59CB\u5BF9\u8BDD\u3002`);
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
          this.currentTurnEl?.querySelectorAll(".ui-approval-reexecuting").forEach(el => el.remove());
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
        const fileResult = event.tool_use_result?.file;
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
    this._lastDeniedSessionId = this._sessionId;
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
    if (this._approvalState === "reexecuting") return;
    card.addClass("ui-approval-approved");
    setCardStatus(card, "已允许，正在重试...");
    disableApprovalButtons(card);
    this.messagesContainer.querySelectorAll(".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)").forEach(el => {
      el.addClass("ui-approval-approved");
      setCardStatus(el as HTMLElement, "\u5DF2\u5305\u542B\u5728\u5BA1\u6279\u4E2D");
      disableApprovalButtons(el as HTMLElement);
    });
    this.startReexecution("\u7528\u6237\u5DF2\u5141\u8BB8\u5DE5\u5177\u64CD\u4F5C\u3002\u8BF7\u91CD\u8BD5\u3002");
  }

  private handleReject(tool: DeniedToolCall, card: HTMLElement): void {
    card.addClass("ui-approval-rejected");
    setCardStatus(card, "已拒绝");
    disableApprovalButtons(card);
    this._deniedTools = this._deniedTools.filter(t => t.toolUseId !== tool.toolUseId);
    if (this._deniedTools.length === 0 && this._approvalState === "pending_approval") {
      this.resetToIdle("\u6240\u6709\u5DE5\u5177\u8BF7\u6C42\u5DF2\u62D2\u7EDD\u3002");
    }
  }

  private handleSupplement(tool: DeniedToolCall, card: HTMLElement): void {
    const actionsEl = card.querySelector(".ui-approval-actions") as HTMLElement;
    if (!actionsEl) return;
    actionsEl.empty();
    const wrapper = actionsEl.createDiv({ cls: "ui-supplement-wrapper" });
    const input = wrapper.createEl("textarea", { cls: "ui-supplement-input", placeholder: "\u6DFB\u52A0\u8865\u5145\u6307\u4EE4..." });
    const btnRow = wrapper.createDiv({ cls: "ui-supplement-btn-row" });
    const confirmBtn = btnRow.createEl("button", { cls: "ui-approval-btn ui-approval-approve", text: "\u786E\u8BA4\u53D1\u9001" });
    const cancelBtn = btnRow.createEl("button", { cls: "ui-approval-btn ui-approval-reject", text: "\u53D6\u6D88" });
    confirmBtn.addEventListener("click", () => {
      if (this._approvalState === "reexecuting") return;
      const supplement = input.value.trim();
      card.addClass("ui-approval-approved");
      const msg = supplement
        ? `\u7528\u6237\u5141\u8BB8\u5E76\u8865\u5145\u6307\u4EE4\uFF1A"${supplement}"\u3002\u8BF7\u6309\u8865\u5145\u6307\u4EE4\u91CD\u8BD5\u3002`
        : "\u7528\u6237\u5DF2\u5141\u8BB8\u5DE5\u5177\u64CD\u4F5C\u3002\u8BF7\u91CD\u8BD5\u3002";
      setCardStatus(card, "已允许");
      disableApprovalButtons(card);
      this.messagesContainer.querySelectorAll(".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)").forEach(el => {
        el.addClass("ui-approval-approved");
        setCardStatus(el as HTMLElement, "\u5DF2\u5305\u542B\u5728\u5BA1\u6279\u4E2D");
        disableApprovalButtons(el as HTMLElement);
      });
      this.startReexecution(msg);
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

  private startReexecution(userMessage: string): void {
    this._approvalState = "reexecuting";
    this._deniedTools = [];
    const sessionId = this._lastDeniedSessionId;
    if (!sessionId) { addSystemMessage(this.messagesContainer, "\u9519\u8BEF\uFF1A\u65E0\u6CD5\u627E\u5230\u4F1A\u8BDD"); this.resetToIdle(""); return; }
    if (this.currentTurnEl) {
      this.currentTurnEl.createDiv({ cls: "ui-approval-reexecuting", text: `${svgRefreshCw()} 已获得权限，重新执行...` });
    }
    this._turnActive = false;
    this.client.resumeWithPermissions(sessionId, userMessage);
  }

  // ─── Result / Error / Exit ───

  private onClientResult(event: ResultEvent): void {
    this.clearStatusTracking();
    removeWaitingIndicator(this.messagesContainer);
    this._turnCount++;
    this._turnActive = false;
    if (this._deniedTools.length > 0 && this._approvalState === "processing") {
      this._approvalState = "pending_approval";
      const cost = event.total_cost_usd;
      if (cost > 0) {
        addSystemMessage(this.messagesContainer, `${this._deniedTools.length} 个工具需要确认 · $${cost.toFixed(4)} · ${event.duration_ms}ms`);
      }
      return;
    }
    this._isProcessing = false;
    this._approvalState = "idle";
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
    if (this._approvalState !== "pending_approval") this.resetToIdle("");
  }

  private onClientExit(code: number | null): void {
    this.clearStatusTracking();
    this.headerStatusEl.textContent = "disconnected";
    this.headerStatusEl.removeClass("ui-status-connected");
    if (this._approvalState !== "pending_approval") {
      this._isProcessing = false;
      this.sendBtn.disabled = false;
    }
  }

  private resetToIdle(message: string): void {
    this.clearStatusTracking();
    this._isProcessing = false;
    this._approvalState = "idle";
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
