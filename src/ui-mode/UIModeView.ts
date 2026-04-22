// UIModeView.ts — 基于 ClaudeStreamClient 的结构化聊天视图
// 三组件架构：思考 / 工具调用 / 内容输出 各自独立的可视化组件
// 内容输出以 Markdown 格式渲染

import { ItemView, WorkspaceLeaf } from "obsidian";
import {
  ClaudeStreamClient,
  type StreamEvent,
  type AssistantEvent,
  type ResultEvent,
  type SystemInitEvent,
  type ToolResultEvent,
  type DeniedToolCall,
} from "./ClaudeStreamClient";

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

  // AI turn — 三个独立组件
  private currentTurnEl: HTMLElement | null = null;       // turn wrapper
  private currentCompThinking: HTMLElement | null = null; // 思考组件
  private currentCompTools: HTMLElement | null = null;    // 工具调用组件容器
  private currentCompContent: HTMLElement | null = null;  // 内容输出组件
  private currentToolRow: HTMLElement | null = null;      // 当前工具行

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
    this.loadStyles();
    this.contentEl.empty();
    this.contentEl.addClass("ai-terminal-ui-mode");

    this.renderHeader();
    this.messagesContainer = this.contentEl.createDiv({ cls: "ui-mode-messages" });
    this.renderInputArea();

    this.addSystemMessage("\u6B63\u5728\u542F\u52A8...");
    this.client.start();
  }

  async onClose(): Promise<void> {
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
    this.addUserMessage(text);
    this.inputEl.value = "";
    this.inputEl.style.height = "auto";
    this._isProcessing = true;
    this._turnActive = false;
    this._approvalState = "processing";
    this._deniedTools = [];
    this.sendBtn.disabled = true;
    this.showWaitingIndicator();
    if (this._sessionId && this._turnCount > 0) {
      this.client.resume(this._sessionId);
      this.client.sendMessage(text);
      this.client.endInput();
    } else {
      this.client.sendMessage(text);
      this.client.endInput();
    }
  }

  // ─── Client Callbacks ───

  private onClientInit(event: SystemInitEvent): void {
    this._sessionId = event.session_id;
    this.headerStatusEl.textContent = "connected";
    this.headerStatusEl.addClass("ui-status-connected");
    this.sendBtn.disabled = false;
    if (this._turnCount === 0) {
      this.addSystemMessage(`${this.options.toolName} \u5DF2\u5C31\u7EEA\u3002\u6A21\u578B: ${event.model}\u3002\u8F93\u5165\u6D88\u606F\u5F00\u59CB\u5BF9\u8BDD\u3002`);
    }
  }

  private onClientStreamEvent(event: StreamEvent): void {
    const e = event.event;
    switch (e.type) {
      case "message_start": {
        this.removeWaitingIndicator();
        this.streamingState = {
          textContent: "", thinkingContent: "",
          currentBlockIndex: -1, currentBlockType: null,
          toolName: "", toolInput: "",
        };
        if (!this._turnActive) {
          this._turnActive = true;
          this.startAITurn();
        } else {
          // agentic 循环内的新一轮：只重置单轮追踪，保留三大组件
          this.currentToolRow = null;
          this.currentTurnEl?.querySelectorAll(".ui-tool-status-running").forEach(el => el.remove());
          this.currentTurnEl?.querySelectorAll(".ui-approval-reexecuting").forEach(el => el.remove());
        }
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
        const delta = e.delta;
        if ("type" in delta) {
          if (delta.type === "text_delta") {
            this.streamingState.textContent += delta.text;
            this.renderContent(this.streamingState.textContent);
          } else if (delta.type === "thinking_delta") {
            this.streamingState.thinkingContent += delta.thinking;
            this.renderThinking(this.streamingState.thinkingContent);
          } else if (delta.type === "input_json_delta") {
            this.streamingState.toolInput += delta.partial_json;
            this.renderToolCall(this.streamingState.toolName, this.streamingState.toolInput);
          }
        }
        break;
      }
      case "content_block_stop": {
        break;
      }
      case "message_delta": {
        if ("delta" in e && "stop_reason" in (e as { delta: { stop_reason: string } }).delta) {
          const stopReason = (e as { delta: { stop_reason: string } }).delta.stop_reason;
          if (stopReason === "tool_use" && this.currentToolRow) {
            const status = this.currentToolRow.querySelector(".ui-tool-status");
            if (status) status.innerHTML = `<span class="ui-status-running">${this.svgLoader()}</span>`;
            this.scrollToBottom();
          }
        }
        break;
      }
      case "message_stop": {
        this.currentTurnEl?.querySelectorAll(".ui-status-running").forEach(el => el.remove());
        this.streamingState = null;
        break;
      }
    }
  }

  private onClientAssistant(_event: AssistantEvent): void {}

  private onClientToolResult(event: ToolResultEvent): void {
    if (!this.currentTurnEl) return;

    for (const item of event.message.content) {
      if (item.type === "tool_result") {
        if (item.is_error && this.isPermissionError(item.content)) continue;

        // 更新当前工具行的状态
        if (this.currentToolRow) {
          const status = this.currentToolRow.querySelector(".ui-tool-status");
          if (status) {
            if (item.is_error) {
              status.innerHTML = `<span class="ui-status-error">${this.svgXCircle()}</span>`;
            } else {
              status.innerHTML = `<span class="ui-status-done">${this.svgCheckCircle()}</span>`;
            }
          }
        }

        // 有文件结果时，在工具行下添加简短摘要
        const fileResult = event.tool_use_result?.file;
        if (fileResult && this.currentCompTools) {
          const fileName = fileResult.filePath.split(/[/\\]/).pop() || fileResult.filePath;
          const summary = this.currentCompTools.createDiv({ cls: "ui-tool-summary" });
          summary.innerHTML = `<span class="ui-tool-summary-name">${this.escapeHtml(fileName)}</span> <span class="ui-tool-summary-meta">${fileResult.numLines} lines</span>`;
        }
      }
    }
    this.scrollToBottom();
  }

  private isPermissionError(content: string): boolean {
    return content.includes("permissions") ||
      content.includes("haven't granted") ||
      content.includes("not allowed");
  }

  // ─── Permission Denied ───

  private onPermissionDenied(deniedTools: DeniedToolCall[]): void {
    this._deniedTools.push(...deniedTools);
    this._lastDeniedSessionId = this._sessionId;
    for (const tool of deniedTools) {
      this.renderApprovalCard(tool);
    }
    this.scrollToBottom();
  }

  private renderApprovalCard(tool: DeniedToolCall): void {
    const parent = this.currentTurnEl || this.messagesContainer;
    const card = parent.createDiv({ cls: "ui-approval-card" });
    card.setAttribute("data-tool-use-id", tool.toolUseId);

    const header = card.createDiv({ cls: "ui-approval-header" });
    header.innerHTML = `${this.svgLock()} <strong>${this.escapeHtml(tool.toolName)}</strong> 需要确认`;

    const params = card.createDiv({ cls: "ui-approval-params" });
    params.textContent = this.summarizeToolInput(tool.toolName, tool.toolInput);

    const detailToggle = card.createEl("button", { cls: "ui-approval-detail-toggle", text: "\u67E5\u770B\u8BE6\u60C5" });
    const detail = card.createDiv({ cls: "ui-approval-detail" });
    detail.style.display = "none";
    detail.innerHTML = `<pre>${this.escapeHtml(JSON.stringify(tool.toolInput, null, 2))}</pre>`;
    detailToggle.addEventListener("click", () => {
      const open = detail.style.display === "none";
      detail.style.display = open ? "block" : "none";
      detailToggle.textContent = open ? "\u9690\u85CF\u8BE6\u60C5" : "\u67E5\u770B\u8BE6\u60C5";
    });

    const actions = card.createDiv({ cls: "ui-approval-actions" });
    this.createApprovalButtons(actions, tool, card);
  }

  private createApprovalButtons(container: HTMLElement, tool: DeniedToolCall, card: HTMLElement): void {
    container.empty();
    const approveBtn = container.createEl("button", { cls: "ui-approval-btn ui-approval-approve", text: "允许" });
    approveBtn.addEventListener("click", () => this.handleApprove(tool, card));
    const rejectBtn = container.createEl("button", { cls: "ui-approval-btn ui-approval-reject", text: "拒绝" });
    rejectBtn.addEventListener("click", () => this.handleReject(tool, card));
    const supplementBtn = container.createEl("button", { cls: "ui-approval-btn ui-approval-supplement", text: "补充" });
    supplementBtn.addEventListener("click", () => this.handleSupplement(tool, card));
  }

  private summarizeToolInput(toolName: string, input: Record<string, unknown>): string {
    switch (toolName) {
      case "Write": return `\u5199\u5165 ${input.file_path || input.filePath || "?"} (${String(input.content || "").length} chars)`;
      case "Edit": return `\u7F16\u8F91 ${input.file_path || input.filePath || "?"}`;
      case "Bash": return `\u6267\u884C: ${input.command || "?"}`;
      default: return `${toolName}: ${JSON.stringify(input).substring(0, 100)}`;
    }
  }

  private handleApprove(tool: DeniedToolCall, card: HTMLElement): void {
    if (this._approvalState === "reexecuting") return;
    card.addClass("ui-approval-approved");
    this.setCardStatus(card, "已允许，正在重试...");
    this.disableApprovalButtons(card);
    this.messagesContainer.querySelectorAll(".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)").forEach(el => {
      el.addClass("ui-approval-approved");
      this.setCardStatus(el as HTMLElement, "\u5DF2\u5305\u542B\u5728\u5BA1\u6279\u4E2D");
      this.disableApprovalButtons(el as HTMLElement);
    });
    this.startReexecution("\u7528\u6237\u5DF2\u5141\u8BB8\u5DE5\u5177\u64CD\u4F5C\u3002\u8BF7\u91CD\u8BD5\u3002");
  }

  private handleReject(tool: DeniedToolCall, card: HTMLElement): void {
    card.addClass("ui-approval-rejected");
    this.setCardStatus(card, "已拒绝");
    this.disableApprovalButtons(card);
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
      this.setCardStatus(card, "已允许");
      this.disableApprovalButtons(card);
      this.messagesContainer.querySelectorAll(".ui-approval-card:not(.ui-approval-approved):not(.ui-approval-rejected)").forEach(el => {
        el.addClass("ui-approval-approved");
        this.setCardStatus(el as HTMLElement, "\u5DF2\u5305\u542B\u5728\u5BA1\u6279\u4E2D");
        this.disableApprovalButtons(el as HTMLElement);
      });
      this.startReexecution(msg);
    });
    cancelBtn.addEventListener("click", () => { this.createApprovalButtons(actionsEl, tool, card); });
    input.focus();
  }

  private startReexecution(userMessage: string): void {
    this._approvalState = "reexecuting";
    this._deniedTools = [];
    const sessionId = this._lastDeniedSessionId;
    if (!sessionId) { this.addSystemMessage("\u9519\u8BEF\uFF1A\u65E0\u6CD5\u627E\u5230\u4F1A\u8BDD"); this.resetToIdle(""); return; }
    if (this.currentTurnEl) {
      this.currentTurnEl.createDiv({ cls: "ui-approval-reexecuting", text: `${this.svgRefreshCw()} 已获得权限，重新执行...` });
    }
    this._turnActive = false;
    this.client.resumeWithPermissions(sessionId, userMessage);
  }

  // ─── Result / Error / Exit ───

  private onClientResult(event: ResultEvent): void {
    this.removeWaitingIndicator();
    this._turnCount++;
    this._turnActive = false;
    if (this._deniedTools.length > 0 && this._approvalState === "processing") {
      this._approvalState = "pending_approval";
      const cost = event.total_cost_usd;
      if (cost > 0) {
        this.addSystemMessage(`${this._deniedTools.length} 个工具需要确认 · $${cost.toFixed(4)} · ${event.duration_ms}ms`);
      }
      return;
    }
    this._isProcessing = false;
    this._approvalState = "idle";
    if (event.is_error) this.addSystemMessage(`会话结束: ${event.subtype}`);
    this.finalizeAITurn();
    const cost = event.total_cost_usd;
    if (cost > 0) this.addSystemMessage(`完成 · $${cost.toFixed(4)} · ${event.duration_ms}ms`);
    this.sendBtn.disabled = false;
  }

  private onClientError(error: string): void {
    this.addSystemMessage(`错误: ${error}`);
    if (this._approvalState !== "pending_approval") this.resetToIdle("");
  }

  private onClientExit(code: number | null): void {
    this.headerStatusEl.textContent = "disconnected";
    this.headerStatusEl.removeClass("ui-status-connected");
    if (this._approvalState !== "pending_approval") {
      this._isProcessing = false;
      this.sendBtn.disabled = false;
    }
  }

  private resetToIdle(message: string): void {
    this._isProcessing = false;
    this._approvalState = "idle";
    this._deniedTools = [];
    this.finalizeAITurn();
    this.sendBtn.disabled = false;
    if (message) this.addSystemMessage(message);
  }

  // ─── Three Independent Components ───

  /** 用户消息（保持气泡样式） */
  private addUserMessage(text: string): void {
    this.removeWaitingIndicator();
    const el = this.messagesContainer.createDiv({ cls: "ui-user-msg" });
    el.createDiv({ cls: "ui-user-bubble", text });
    this.scrollToBottom();
  }

  /** 开始一个 AI turn（创建不可见的 turn wrapper） */
  private startAITurn(): void {
    const turn = this.messagesContainer.createDiv({ cls: "ui-ai-turn" });
    const label = turn.createDiv({ cls: "ui-ai-turn-label" });
    label.textContent = this.options.toolName;
    // 等待动画点
    const dots = label.createSpan({ cls: "ui-ai-turn-dots" });
    this.currentTurnEl = turn;
    this.currentCompThinking = null;
    this.currentCompTools = null;
    this.currentCompContent = null;
    this.currentToolRow = null;
    this.scrollToBottom();
  }

  private renderThinking(text: string): void {
    if (!this.currentTurnEl) return;
    this.currentTurnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

    if (!this.currentCompThinking) {
      const comp = this.currentTurnEl.createDiv({ cls: "ui-comp ui-comp-thinking" });
      const header = comp.createDiv({ cls: "ui-comp-thinking-header" });
      header.setAttribute("data-open", "false");
      const brainSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M9 13a4.5 4.5 0 0 0 3-4"/><path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/><path d="M3.477 10.896a4 4 0 0 1 .585-.396"/><path d="M6 18a4 4 0 0 1-1.967-.516"/><path d="M12 13h4"/><path d="M12 18h6a2 2 0 0 1 2 2v1"/><path d="M12 8h8"/><path d="M16 8V5a2 2 0 0 1 2-2"/><circle cx="16" cy="13" r=".5"/><circle cx="18" cy="3" r=".5"/><circle cx="20" cy="21" r=".5"/><circle cx="20" cy="8" r=".5"/></svg>`;
      const chevronSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><polyline points="6 9 12 15 18 9"/></svg>`;
      header.innerHTML = `${brainSvg} <span class="ui-comp-thinking-title">思考过程</span> <span class="ui-comp-thinking-toggle">${chevronSvg}</span>`;
      const body = comp.createDiv({ cls: "ui-comp-thinking-body" });
      body.style.display = "none";
      this.currentCompThinking = body;

      header.addEventListener("click", () => {
        const open = body.style.display === "none";
        body.style.display = open ? "block" : "none";
        header.setAttribute("data-open", String(open));
      });
    }

    this.currentCompThinking.textContent = text;
    this.scrollToBottom();
  }

  /** 组件二：工具调用 — 每个工具一行紧凑记录 */
  private renderToolCall(toolName: string, partialInput: string): void {
    if (!this.currentTurnEl) return;
    this.currentTurnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

    if (!this.currentCompTools) {
      this.currentCompTools = this.currentTurnEl.createDiv({ cls: "ui-comp ui-comp-tools" });
    }

    // 同一个 tool_use block 内持续更新
    if (!this.currentToolRow || this.currentToolRow.dataset.toolName !== toolName) {
      const row = this.currentCompTools.createDiv({ cls: "ui-tool-row" });
      row.dataset.toolName = toolName;
      const icon = this.getToolIcon(toolName);
      row.innerHTML = `<span class="ui-tool-row-icon">${icon}</span> <span class="ui-tool-row-name">${this.escapeHtml(toolName)}</span> <span class="ui-tool-row-params"></span> <span class="ui-tool-status"></span>`;
      this.currentToolRow = row;
    }

    // 更新参数摘要
    const paramsEl = this.currentToolRow.querySelector(".ui-tool-row-params");
    if (paramsEl) {
      let summary = "";
      try {
        const parsed = JSON.parse(partialInput);
        summary = this.summarizeToolInputCompact(toolName, parsed);
      } catch { summary = ""; }
      paramsEl.textContent = summary;
    }
    this.scrollToBottom();
  }

  private svgLoader(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"/><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"/></svg>`;
  }
  private svgCheckCircle(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
  }
  private svgXCircle(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
  }
  private svgLock(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  }
  private svgRefreshCw(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`;
  }
  private svgAlertTriangle(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
  }
  private getToolIcon(toolName: string): string {
    const svg = (path: string) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block">${path}</svg>`;
    switch (toolName) {
      case "Read": return svg('<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>');
      case "Write": return svg('<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><path d="M10 9H8"/>');
      case "Edit": return svg('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>');
      case "Bash": return svg('<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>');
      case "Glob": return svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>');
      case "Grep": return svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>');
      case "LS": return svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>');
      default: return svg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>');
    }
  }

  private summarizeToolInputCompact(toolName: string, input: Record<string, unknown>): string {
    switch (toolName) {
      case "Read": case "Write": case "Edit": {
        const fp = String(input.file_path || input.filePath || "");
        return fp.split(/[/\\]/).pop() || fp;
      }
      case "Bash": {
        const cmd = String(input.command || "");
        return cmd.length > 35 ? cmd.substring(0, 35) + "\u2026" : cmd;
      }
      case "Glob": return String(input.pattern || "");
      case "Grep": return `"${input.pattern || ""}"`;
      default: return "";
    }
  }

  /** 组件三：内容输出 — Markdown 渲染 */
  private renderContent(text: string): void {
    if (!this.currentTurnEl) return;
    this.currentTurnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

    if (!this.currentCompContent) {
      this.currentCompContent = this.currentTurnEl.createDiv({ cls: "ui-comp ui-comp-content" });
    }

    this.currentCompContent.innerHTML = this.renderMarkdown(text);

    // 绑定代码块复制按钮（每次 innerHTML 覆盖后重新绑定）
    this.currentCompContent.querySelectorAll(".md-code-copy").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = (btn as HTMLElement).closest(".md-code-block")?.querySelector("pre")?.textContent || "";
        navigator.clipboard.writeText(code).then(() => {
          (btn as HTMLElement).textContent = "已复制";
          setTimeout(() => (btn as HTMLElement).textContent = "复制", 1500);
        });
      });
    });

    this.scrollToBottom();
  }

  private finalizeAITurn(): void {
    if (this.currentTurnEl) {
      this.currentTurnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());
      this.currentTurnEl.removeClass("ui-ai-turn-active");
    }
    this.currentTurnEl = null;
    this.currentCompThinking = null;
    this.currentCompTools = null;
    this.currentCompContent = null;
    this.currentToolRow = null;
  }

  // ─── Utility ───

  private addSystemMessage(text: string): void {
    this.messagesContainer.createDiv({ cls: "ui-system-msg", text });
    this.scrollToBottom();
  }

  private showWaitingIndicator(): void {
    this.removeWaitingIndicator();
    const el = this.messagesContainer.createDiv({ cls: "ui-waiting" });
    el.createSpan({ cls: "ui-waiting-dot" });
    el.createSpan({ cls: "ui-waiting-dot" });
    el.createSpan({ cls: "ui-waiting-dot" });
    this.scrollToBottom();
  }

  private removeWaitingIndicator(): void {
    this.messagesContainer.querySelectorAll(".ui-waiting").forEach(el => el.remove());
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    });
  }

  private setCardStatus(card: HTMLElement, status: string): void {
    let el = card.querySelector(".ui-approval-status") as HTMLElement;
    if (!el) el = card.createDiv({ cls: "ui-approval-status" });
    el.textContent = status;
  }

  private disableApprovalButtons(card: HTMLElement): void {
    card.querySelectorAll(".ui-approval-btn").forEach(btn => { (btn as HTMLButtonElement).disabled = true; });
  }

  // ─── Markdown 渲染 ───

  private renderMarkdown(text: string): string {
    // 先提取代码块，避免内部内容被其他规则处理
    const codeBlocks: { placeholder: string; html: string }[] = [];
    let codeIndex = 0;

    let html = text.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
      const placeholder = `__CODE_BLOCK_${codeIndex++}__`;
      const escapedCode = this.escapeHtml(code);
      const copyBtn = `<button class="md-code-copy">复制</button>`;
      codeBlocks.push({
        placeholder,
        html: `<div class="md-code-block"><div class="md-code-header"><span class="md-code-lang">${lang || "code"}</span>${copyBtn}</div><pre><code>${escapedCode}</code></pre></div>`
      });
      return placeholder;
    });

    // 转义剩余 HTML
    html = this.escapeHtml(html);

    // 处理表格（必须在换行前）
    html = this.renderTables(html);

    // 引用块
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote class="md-blockquote">$1</blockquote>');

    // 行内代码
    html = html.replace(/`([^`]+)`/g, "<code class=\"md-inline-code\">$1</code>");

    // 标题
    html = html.replace(/^### (.+)$/gm, '<div class="md-h3">$1</div>');
    html = html.replace(/^## (.+)$/gm, '<div class="md-h2">$1</div>');
    html = html.replace(/^# (.+)$/gm, '<div class="md-h1">$1</div>');

    // 粗体 / 斜体
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

    // 链接
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" class="md-link">$1</a>');

    // 任务列表（必须在无序列表之前处理）
    html = html.replace(/^(\s*)[-*] \[ \] (.+)$/gm, '<div class="md-list-item"><span class="md-task-box"></span> $2</div>');
    html = html.replace(/^(\s*)[-*] \[x\] (.+)$/gm, '<div class="md-list-item"><span class="md-task-box md-task-checked"></span> $2</div>');

    // 无序列表
    html = html.replace(/^(\s*)[-*] (.+)$/gm, '<div class="md-list-item"><span class="md-list-bullet">&#8226;</span> $2</div>');

    // 有序列表（保留实际序号）
    html = html.replace(/^(\s*)(\d+)\. (.+)$/gm, '<div class="md-list-item"><span class="md-list-num">$2.</span> $3</div>');

    // 分隔线
    html = html.replace(/^---+/gm, '<div class="md-hr"></div>');

    // 恢复代码块
    for (const { placeholder, html: blockHtml } of codeBlocks) {
      html = html.replace(placeholder, blockHtml);
    }

    // 换行
    html = html.replace(/\n/g, "<br>");

    return html;
  }

  private renderTables(html: string): string {
    // 匹配以 | 开头和结尾的连续行
    return html.replace(/((?:\s*\|[^\n]*\|\n?)+)/g, (match) => {
      const rows = match.trim().split('\n').map(r => r.trim()).filter(r => r);
      if (rows.length < 2) return match;

      // 检查是否有分隔行 (| --- | --- |)
      const separatorIndex = rows.findIndex(r => {
        const stripped = r.replace(/^\|/, '').replace(/\|$/, '').trim();
        return /^[\s|:-]*-[\s|:-]*$/.test(stripped);
      });
      if (separatorIndex === -1) return match; // 没有分隔行，不是表格

      let out = '<table class="md-table">';
      let isHeader = true;
      for (let i = 0; i < rows.length; i++) {
        if (i === separatorIndex) {
          isHeader = false;
          continue;
        }
        const row = rows[i];
        const cells = row.split('|').map(c => c.trim()).filter((c, idx, arr) => {
          if ((idx === 0 || idx === arr.length - 1) && c === '') return false;
          return true;
        });
        if (cells.length === 0) continue;
        const tag = isHeader ? 'th' : 'td';
        out += `<tr>${cells.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
        isHeader = false;
      }
      out += '</table>';
      return out;
    });
  }

  private escapeHtml(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // ─── Styles ───

  private loadStyles(): void {
    const doc = this.contentEl.ownerDocument || document;
    const id = "ai-terminal-ui-styles";
    if (doc.getElementById(id)) return;
    const style = doc.createElement("style");
    style.id = id;
    style.textContent = `
/* ═══ Core Layout ═══ */
.ai-terminal-ui-mode {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--background-primary);
}

/* ═══ Header ═══ */
.ui-mode-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 18px;
  border-bottom: 1px solid var(--background-modifier-border);
  background: var(--background-secondary);
}
.ui-mode-header-left { display: flex; align-items: center; gap: 10px; }
.ui-mode-title {
  font-weight: 600;
  font-size: 14px;
  color: var(--text-normal);
  letter-spacing: -0.01em;
}
.ui-mode-status {
  font-size: 10px;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--background-modifier-border);
  color: var(--text-muted);
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  transition: all 0.2s ease;
}
.ui-status-connected {
  background: rgba(46, 160, 67, 0.12);
  color: #2ea043;
}
.ui-mode-toggle {
  padding: 4px 12px;
  font-size: 11px;
  font-weight: 500;
  border-radius: 6px;
  background: var(--background-modifier-form-field);
  border: 1px solid var(--background-modifier-border);
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}
.ui-mode-toggle:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}

/* ═══ Messages Container ═══ */
.ui-mode-messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* ═══ Animations ═══ */
@keyframes uiFadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes uiPulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}
@keyframes uiSpin {
  to { transform: rotate(360deg); }
}

/* ═══ User Message ═══ */
.ui-user-msg {
  display: flex;
  justify-content: flex-end;
  animation: uiFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
.ui-user-bubble {
  max-width: 78%;
  padding: 10px 16px;
  border-radius: 18px 18px 4px 18px;
  background: var(--interactive-accent);
  color: var(--text-on-accent);
  font-size: 14px;
  line-height: 1.55;
  word-break: break-word;
  box-shadow: 0 1px 2px rgba(0,0,0,0.08);
}

/* ═══ AI Turn ═══ */
.ui-ai-turn {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 92%;
  animation: uiFadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.ui-ai-turn-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-faint);
  padding-left: 4px;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  display: flex;
  align-items: center;
  gap: 6px;
}
.ui-ai-turn-dots {
  display: inline-flex;
  gap: 3px;
}
.ui-ai-turn-dots span {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-faint);
  display: inline-block;
  animation: uiPulse 1.4s infinite ease-in-out;
}
.ui-ai-turn-dots span:nth-child(2) { animation-delay: 0.2s; }
.ui-ai-turn-dots span:nth-child(3) { animation-delay: 0.4s; }

/* ═══ Component Base ═══ */
.ui-comp {
  position: relative;
}

/* ═══ Thinking Block ═══ */
.ui-comp-thinking {
  border-left: 2px solid var(--background-modifier-border);
  padding-left: 12px;
  margin-left: 2px;
}
.ui-comp-thinking-header {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 3px 0;
  user-select: none;
  color: var(--text-faint);
  transition: color 0.15s ease;
}
.ui-comp-thinking-header:hover {
  color: var(--text-muted);
}
.ui-comp-thinking-header svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  opacity: 0.6;
}
.ui-comp-thinking-title {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.2px;
}
.ui-comp-thinking-toggle {
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  opacity: 0.5;
}
.ui-comp-thinking-header[data-open="true"] .ui-comp-thinking-toggle {
  transform: rotate(180deg);
}
.ui-comp-thinking-body {
  margin-top: 6px;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--background-secondary-alt);
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-muted);
  white-space: pre-wrap;
  max-height: 200px;
  overflow-y: auto;
  display: none;
}

/* ═══ Tool Calls ═══ */
.ui-comp-tools {
  border-left: 2px solid var(--background-modifier-border);
  padding-left: 12px;
  margin-left: 2px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ui-tool-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  font-size: 12px;
  line-height: 1.4;
  background: var(--background-secondary);
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.ui-tool-row:hover {
  border-color: var(--background-modifier-border-hover, var(--background-modifier-border));
  background: var(--background-secondary-alt);
}
.ui-tool-row-icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  opacity: 0.6;
  color: var(--text-muted);
}
.ui-tool-row-icon svg {
  width: 100%;
  height: 100%;
}
.ui-tool-row-name {
  font-weight: 600;
  color: var(--text-accent, var(--text-normal));
  font-family: var(--font-monospace);
  font-size: 11px;
}
.ui-tool-row-params {
  color: var(--text-muted);
  font-family: var(--font-monospace);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 240px;
  opacity: 0.8;
}
.ui-tool-status {
  margin-left: auto;
  flex-shrink: 0;
  display: flex;
  align-items: center;
}
.ui-tool-status svg {
  width: 14px;
  height: 14px;
}
.ui-status-running {
  animation: uiSpin 1s linear infinite;
}
.ui-status-done {
  color: #2ea043;
}
.ui-status-error {
  color: var(--text-error, #e74c3c);
}
.ui-tool-summary {
  padding: 2px 0 2px 30px;
  font-size: 11px;
  color: var(--text-faint);
}
.ui-tool-summary-name {
  font-family: var(--font-monospace);
  color: var(--text-muted);
}
.ui-tool-summary-meta {
  margin-left: 4px;
  opacity: 0.7;
}

/* ═══ Content (Markdown) ═══ */
.ui-comp-content {
  font-size: 14px;
  line-height: 1.65;
  color: var(--text-normal);
  word-break: break-word;
}
.ui-comp-content:empty { display: none; }

/* Markdown */
.md-h1 {
  font-size: 20px;
  font-weight: 700;
  margin: 16px 0 8px;
  color: var(--text-normal);
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.md-h2 {
  font-size: 17px;
  font-weight: 600;
  margin: 14px 0 6px;
  color: var(--text-normal);
  letter-spacing: -0.01em;
  line-height: 1.25;
  border-bottom: 1px solid var(--background-modifier-border);
  padding-bottom: 4px;
}
.md-h3 {
  font-size: 15px;
  font-weight: 600;
  margin: 12px 0 4px;
  color: var(--text-normal);
  line-height: 1.3;
}
.md-code-block {
  margin: 12px 0;
  border-radius: 8px;
  overflow: hidden;
  background: var(--background-primary-alt);
  border: 1px solid var(--background-modifier-border);
}
.md-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: var(--background-secondary-alt);
  border-bottom: 1px solid var(--background-modifier-border);
}
.md-code-lang {
  font-size: 10px;
  text-transform: uppercase;
  color: var(--text-faint);
  letter-spacing: 0.5px;
  font-family: var(--font-monospace);
  font-weight: 500;
}
.md-code-copy {
  padding: 2px 8px;
  font-size: 10px;
  border-radius: 4px;
  background: transparent;
  border: 1px solid var(--background-modifier-border);
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}
.md-code-copy:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}
.md-code-block pre {
  margin: 0;
  padding: 12px;
  overflow-x: auto;
  font-size: 12.5px;
  line-height: 1.5;
}
.md-code-block code {
  font-family: var(--font-monospace);
  background: transparent;
}
.md-inline-code {
  font-family: var(--font-monospace);
  font-size: 0.88em;
  background: var(--background-secondary-alt);
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--background-modifier-border);
  color: var(--text-accent, var(--text-normal));
}
.md-blockquote {
  margin: 8px 0;
  padding: 8px 14px;
  border-left: 3px solid var(--interactive-accent);
  background: var(--background-secondary-alt);
  border-radius: 0 6px 6px 0;
  color: var(--text-muted);
  font-style: italic;
}
.md-list-item {
  padding-left: 18px;
  position: relative;
  margin: 4px 0;
}
.md-list-bullet {
  position: absolute;
  left: 2px;
  color: var(--text-faint);
  font-size: 10px;
  top: 2px;
}
.md-list-num {
  position: absolute;
  left: 0;
  color: var(--text-faint);
  font-size: 11px;
  font-family: var(--font-monospace);
}
.md-hr {
  border: none;
  border-top: 1px solid var(--background-modifier-border);
  margin: 14px 0;
}
.md-table {
  width: 100%;
  border-collapse: collapse;
  margin: 12px 0;
  font-size: 13px;
}
.md-table th,
.md-table td {
  padding: 6px 10px;
  border: 1px solid var(--background-modifier-border);
  text-align: left;
}
.md-table th {
  background: var(--background-secondary-alt);
  font-weight: 600;
  font-size: 12px;
}
.md-table tr:nth-child(even) {
  background: var(--background-secondary);
}
.md-link {
  color: var(--text-accent, var(--interactive-accent));
  text-decoration: none;
  border-bottom: 1px solid rgba(var(--interactive-accent-rgb, 100,100,100), 0.2);
  transition: border-color 0.15s ease;
}
.md-link:hover {
  border-bottom-color: var(--interactive-accent);
}
.md-task-box {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 1.5px solid var(--background-modifier-border);
  border-radius: 3px;
  margin-right: 4px;
  vertical-align: middle;
  position: relative;
  top: -1px;
}
.md-task-checked {
  background: var(--interactive-accent);
  border-color: var(--interactive-accent);
}
.md-task-checked::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 1px;
  width: 4px;
  height: 8px;
  border: solid var(--text-on-accent);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}

/* ═══ Waiting ═══ */
.ui-waiting {
  display: flex;
  gap: 4px;
  padding: 10px 4px;
  align-items: center;
}
.ui-waiting-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-faint);
  animation: uiPulse 1.4s infinite ease-in-out;
}
.ui-waiting-dot:nth-child(2) { animation-delay: 0.2s; }
.ui-waiting-dot:nth-child(3) { animation-delay: 0.4s; }

/* ═══ System Message ═══ */
.ui-system-msg {
  text-align: center;
  padding: 6px 12px;
  font-size: 11px;
  color: var(--text-faint);
  background: var(--background-secondary);
  border-radius: 6px;
  align-self: center;
  max-width: 80%;
  line-height: 1.4;
}

/* ═══ Input Area ═══ */
.ui-mode-input-container {
  border-top: 1px solid var(--background-modifier-border);
  padding: 12px 18px;
  background: var(--background-secondary);
}
.ui-mode-input {
  width: 100%;
  min-height: 42px;
  max-height: 180px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  font-size: 14px;
  resize: vertical;
  outline: none;
  font-family: inherit;
  line-height: 1.5;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.ui-mode-input:focus {
  border-color: var(--interactive-accent);
  box-shadow: 0 0 0 3px rgba(var(--interactive-accent-rgb, 100,100,100), 0.08);
}
.ui-mode-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
}
.ui-mode-shortcuts {
  display: flex;
  gap: 6px;
}
.ui-mode-shortcut-btn {
  padding: 3px 10px;
  font-size: 11px;
  font-weight: 500;
  border-radius: 6px;
  background: transparent;
  border: 1px solid var(--background-modifier-border);
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}
.ui-mode-shortcut-btn:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
  border-color: var(--background-modifier-border-hover, var(--background-modifier-border));
}
.ui-mode-send-btn {
  padding: 6px 18px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 8px;
  background: var(--interactive-accent);
  color: var(--text-on-accent);
  border: none;
  cursor: pointer;
  transition: all 0.15s ease;
  display: flex;
  align-items: center;
  gap: 4px;
}
.ui-mode-send-btn:hover:not(:disabled) {
  opacity: 0.9;
  transform: translateY(-1px);
}
.ui-mode-send-btn:active:not(:disabled) {
  transform: scale(0.98);
}
.ui-mode-send-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/* ═══ Approval Card ═══ */
.ui-approval-card {
  margin: 8px 0;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid rgba(229, 161, 0, 0.2);
  background: rgba(229, 161, 0, 0.04);
}
.ui-approval-header {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-warning, #d4a017);
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}
.ui-approval-header svg {
  width: 14px;
  height: 14px;
}
.ui-approval-params {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-bottom: 8px;
  padding: 6px 10px;
  background: var(--background-primary);
  border-radius: 6px;
  font-family: var(--font-monospace);
  border: 1px solid var(--background-modifier-border);
}
.ui-approval-detail-toggle {
  font-size: 10.5px;
  padding: 2px 8px;
  border: none;
  background: transparent;
  color: var(--text-accent);
  cursor: pointer;
  margin-bottom: 4px;
  border-radius: 4px;
  transition: background 0.15s ease;
}
.ui-approval-detail-toggle:hover {
  background: var(--background-modifier-hover);
}
.ui-approval-detail {
  font-size: 11px;
  padding: 8px;
  background: var(--background-primary);
  border-radius: 6px;
  overflow-x: auto;
  margin-bottom: 6px;
  border: 1px solid var(--background-modifier-border);
}
.ui-approval-detail pre {
  margin: 0;
  font-family: var(--font-monospace);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-all;
}
.ui-approval-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.ui-approval-btn {
  padding: 4px 14px;
  font-size: 11.5px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border);
  cursor: pointer;
  font-weight: 500;
  transition: all 0.15s ease;
}
.ui-approval-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.ui-approval-approve {
  background: rgba(46, 160, 67, 0.1);
  color: #2ea043;
  border-color: rgba(46, 160, 67, 0.25);
}
.ui-approval-approve:hover:not(:disabled) {
  background: rgba(46, 160, 67, 0.18);
  transform: translateY(-1px);
}
.ui-approval-reject {
  background: rgba(229, 75, 75, 0.06);
  color: var(--text-error, #e74c3c);
  border-color: rgba(229, 75, 75, 0.25);
}
.ui-approval-reject:hover:not(:disabled) {
  background: rgba(229, 75, 75, 0.12);
  transform: translateY(-1px);
}
.ui-approval-supplement {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}
.ui-approval-supplement:hover:not(:disabled) {
  background: var(--background-modifier-accent);
  transform: translateY(-1px);
}
.ui-approval-status {
  font-size: 11px;
  color: var(--text-faint);
  margin-top: 4px;
  font-style: italic;
}
.ui-approval-approved {
  border-color: rgba(46, 160, 67, 0.2);
  background: rgba(46, 160, 67, 0.02);
}
.ui-approval-rejected {
  border-color: rgba(229, 75, 75, 0.2);
  background: rgba(229, 75, 75, 0.02);
}
.ui-approval-reexecuting {
  padding: 6px 12px;
  font-size: 11.5px;
  color: var(--text-accent);
  font-style: italic;
  display: flex;
  align-items: center;
  gap: 6px;
}
.ui-supplement-wrapper {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}
.ui-supplement-input {
  width: 100%;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  font-size: 12px;
  resize: vertical;
  outline: none;
  font-family: inherit;
  line-height: 1.4;
}
.ui-supplement-input:focus {
  border-color: var(--interactive-accent);
}
.ui-supplement-btn-row {
  display: flex;
  gap: 6px;
}
`;
    doc.head.appendChild(style);
  }
}
