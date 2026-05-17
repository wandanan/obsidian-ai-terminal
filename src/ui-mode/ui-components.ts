// ui-components.ts — DOM 组件渲染辅助函数

import { getToolIcon } from "./ui-icons";
import { renderMarkdown, escapeHtml, bindCodeCopyButtons } from "./ui-markdown";
import type { DeniedToolCall } from "./claude-types";

// ─── Tool input summarization ───

export function summarizeToolInput(toolName: string, input: Record<string, unknown>): string {
  switch (toolName) {
    case "Write": return `\u5199\u5165 ${input.file_path || input.filePath || "?"} (${String(input.content || "").length} chars)`;
    case "Edit": return `\u7F16\u8F91 ${input.file_path || input.filePath || "?"}`;
    case "Bash": return `\u6267\u884C: ${input.command || "?"}`;
    default: return `${toolName}: ${JSON.stringify(input).substring(0, 100)}`;
  }
}

export function summarizeToolInputCompact(toolName: string, input: Record<string, unknown>): string {
  switch (toolName) {
    case "Read": case "Write": case "Edit": {
      const fp = String(input.file_path || input.filePath || "");
      return fp.split(/[/\\]/).pop() || fp;
    }
    case "Bash": {
      const cmd = String(input.command || "");
      return cmd.length > 18 ? cmd.substring(0, 18) + "\u2026" : cmd;
    }
    case "Glob": return String(input.pattern || "");
    case "Grep": return `"${input.pattern || ""}"`;
    default: return "";
  }
}

// ─── Approval card helpers ───

export function setCardStatus(card: HTMLElement, status: string): void {
  let el = card.querySelector(".ui-approval-status") as HTMLElement;
  if (!el) el = card.createDiv({ cls: "ui-approval-status" });
  el.textContent = status;
}

export function disableApprovalButtons(card: HTMLElement): void {
  card.querySelectorAll(".ui-approval-btn").forEach(btn => { (btn as HTMLButtonElement).disabled = true; });
}

export interface ApprovalCallbacks {
  onApprove: (tool: DeniedToolCall, card: HTMLElement) => void;
  onReject: (tool: DeniedToolCall, card: HTMLElement) => void;
  onSupplement: (tool: DeniedToolCall, card: HTMLElement) => void;
}

export function createApprovalButtons(container: HTMLElement, tool: DeniedToolCall, card: HTMLElement, callbacks: ApprovalCallbacks): void {
  container.empty();
  const approveBtn = container.createEl("button", { cls: "ui-approval-btn ui-approval-approve", text: "允许" });
  approveBtn.addEventListener("click", () => callbacks.onApprove(tool, card));
  const rejectBtn = container.createEl("button", { cls: "ui-approval-btn ui-approval-reject", text: "拒绝" });
  rejectBtn.addEventListener("click", () => callbacks.onReject(tool, card));
  const supplementBtn = container.createEl("button", { cls: "ui-approval-btn ui-approval-supplement", text: "补充" });
  supplementBtn.addEventListener("click", () => callbacks.onSupplement(tool, card));
}

export function renderApprovalCard(parent: HTMLElement, tool: DeniedToolCall, callbacks: ApprovalCallbacks): HTMLElement {
  const card = parent.createDiv({ cls: "ui-approval-card" });
  card.setAttribute("data-tool-use-id", tool.toolUseId);

  const header = card.createDiv({ cls: "ui-approval-header" });
  header.innerHTML = `${svgLock()} <strong>${escapeHtml(tool.toolName)}</strong> 需要确认`;

  const params = card.createDiv({ cls: "ui-approval-params" });
  params.textContent = summarizeToolInput(tool.toolName, tool.toolInput);

  const detailToggle = card.createEl("button", { cls: "ui-approval-detail-toggle", text: "\u67E5\u770B\u8BE6\u60C5" });
  const detail = card.createDiv({ cls: "ui-approval-detail" });
  detail.style.display = "none";
  detail.innerHTML = `<pre>${escapeHtml(JSON.stringify(tool.toolInput, null, 2))}</pre>`;
  detailToggle.addEventListener("click", () => {
    const open = detail.style.display === "none";
    detail.style.display = open ? "block" : "none";
    detailToggle.textContent = open ? "\u9690\u85CF\u8BE6\u60C5" : "\u67E5\u770B\u8BE6\u60C5";
  });

  const actions = card.createDiv({ cls: "ui-approval-actions" });
  createApprovalButtons(actions, tool, card, callbacks);

  return card;
}

// Re-import for local use within this module
import { svgLock } from "./ui-icons";
import { svgLoader, svgCheckCircle, svgXCircle, svgRefreshCw, svgCopy, svgCopied } from "./ui-icons";

// ─── Message components ───

export function addUserMessage(messagesContainer: HTMLElement, text: string): void {
  removeWaitingIndicator(messagesContainer);
  const el = messagesContainer.createDiv({ cls: "ui-user-msg" });
  el.createDiv({ cls: "ui-user-bubble", text });
  forceScrollToBottom(messagesContainer);
}

export function addSystemMessage(messagesContainer: HTMLElement, text: string): void {
  messagesContainer.createDiv({ cls: "ui-system-msg", text });
  forceScrollToBottom(messagesContainer);
}

export function startAITurn(messagesContainer: HTMLElement, toolName: string): HTMLElement {
  const turn = messagesContainer.createDiv({ cls: "ui-ai-turn" });
  const label = turn.createDiv({ cls: "ui-ai-turn-label" });
  label.textContent = toolName;
  // 等待动画点
  const dots = label.createSpan({ cls: "ui-ai-turn-dots" });
  forceScrollToBottom(messagesContainer);
  return turn;
}

// ─── Three independent visual components ───

export function renderThinking(
  turnEl: HTMLElement,
  compRef: { el: HTMLElement | null },
  text: string,
  recyclableBody?: HTMLElement | null
): void {
  turnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

  if (!compRef.el) {
    if (recyclableBody && recyclableBody.parentElement?.classList.contains("ui-comp-thinking")) {
      // 跨迭代回收：移动已有思考组件到末尾保持时间顺序
      const comp = recyclableBody.parentElement;
      turnEl.appendChild(comp);
      compRef.el = recyclableBody;
    } else {
      const comp = turnEl.createDiv({ cls: "ui-comp ui-comp-thinking" });
      const header = comp.createDiv({ cls: "ui-comp-thinking-header" });
      header.setAttribute("data-open", "true");
      const brainSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M9 13a4.5 4.5 0 0 0 3-4"/><path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/><path d="M3.477 10.896a4 4 0 0 1 .585-.396"/><path d="M6 18a4 4 0 0 1-1.967-.516"/><path d="M12 13h4"/><path d="M12 18h6a2 2 0 0 1 2 2v1"/><path d="M12 8h8"/><path d="M16 8V5a2 2 0 0 1 2-2"/><circle cx="16" cy="13" r=".5"/><circle cx="18" cy="3" r=".5"/><circle cx="20" cy="21" r=".5"/><circle cx="20" cy="8" r=".5"/></svg>`;
      const chevronSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><polyline points="6 9 12 15 18 9"/></svg>`;
      header.innerHTML = `${brainSvg} <span class="ui-comp-thinking-title">思考过程</span> <span class="ui-comp-thinking-toggle">${chevronSvg}</span>`;
      const body = comp.createDiv({ cls: "ui-comp-thinking-body" });
      // 思考内容默认可见，展示智能体"边想边行动"的特点
      body.style.display = "block";
      compRef.el = body;

      header.addEventListener("click", () => {
        const open = body.style.display === "none";
        body.style.display = open ? "block" : "none";
        header.setAttribute("data-open", String(open));
      });
    }
  }

  // 流式写入时标记为活跃，末尾显示铜色闪烁光标
  compRef.el.textContent = text;
  const comp = compRef.el.parentElement;
  if (comp) comp.setAttribute("data-active", "true");
}

// 创建工具链连接器（——●—— 光效连线）
function createConnector(container: HTMLElement, stepIndex: number): void {
  const conn = container.createDiv({ cls: "tool-connector" });
  conn.style.setProperty("--delay", `${stepIndex * 0.4}s`);
  conn.createDiv({ cls: "conn-line" });
  conn.createDiv({ cls: "conn-photon" });
  conn.createDiv({ cls: "conn-dot" });
}

// 触发复用脉冲动效
function triggerReusePulse(el: HTMLElement): void {
  el.removeClass("reuse");
  void el.offsetWidth;
  el.addClass("reuse");
}

export function renderToolCall(
  turnEl: HTMLElement,
  compRef: { el: HTMLElement | null },
  toolName: string,
  partialInput: string,
  currentToolRowRef: { el: HTMLElement | null },
  _recyclableRow?: HTMLElement | null
): void {
  turnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

  if (!compRef.el) {
    const tools = turnEl.createDiv({ cls: "ui-comp ui-comp-tools tool-chain" });
    compRef.el = tools;
  }

  const chainEl = compRef.el;

  // 查找该工具是否已在链中
  const existingNode = chainEl.querySelector(`.ui-tool-row.node[data-tool-name="${CSS.escape(toolName)}"]`) as HTMLElement | null;

  if (existingNode) {
    // 工具已在链中 → 不入链，临时激活 + 脉冲表示复用
    existingNode.removeClass("ui-tool-row-done");
    existingNode.addClass("processing");
    const cursor = existingNode.querySelector(".cursor");
    if (cursor) (cursor as HTMLElement).style.display = "inline-block";
    const status = existingNode.querySelector(".ui-tool-status");
    if (status) status.innerHTML = "";
    triggerReusePulse(existingNode);
    currentToolRowRef.el = existingNode;
  } else {
    // 新工具入链：创建节点 + 入链动效 + 连接器
    const existingRows = chainEl.querySelectorAll(".ui-tool-row.node");
    const stepIdx = existingRows.length;
    if (stepIdx > 0) {
      createConnector(chainEl, stepIdx);
    }
    const row = chainEl.createDiv({ cls: "ui-tool-row node processing" });
    row.style.setProperty("--delay", `${stepIdx * 0.4}s`);
    row.setAttribute("data-tool-name", toolName);
    const icon = getToolIcon(toolName);
    row.innerHTML = `<span class="ui-tool-row-icon">${icon}</span> <span class="ui-tool-row-name">${escapeHtml(toolName)}</span> <span class="ui-tool-row-params"></span> <span class="ui-tool-status"></span><span class="cursor"></span>`;
    currentToolRowRef.el = row;
  }
}

export function renderContent(compRef: { el: HTMLElement | null }, turnEl: HTMLElement, text: string): void {
  turnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

  if (!compRef.el) {
    compRef.el = turnEl.createDiv({ cls: "ui-comp ui-comp-content" });
  }

  compRef.el.innerHTML = renderMarkdown(text);

  // 绑定代码块复制按钮（每次 innerHTML 覆盖后重新绑定）
  bindCodeCopyButtons(compRef.el);
}

export function finalizeAITurn(turnEl: HTMLElement | null): void {
  if (turnEl) {
    turnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());
    turnEl.removeClass("ui-ai-turn-active");

    // 添加"复制全部"按钮（如果还没有）
    if (!turnEl.querySelector(".ui-turn-copy-btn")) {
      const copyBtn = turnEl.createEl("button", { cls: "ui-turn-copy-btn" });
      copyBtn.innerHTML = svgCopy();
      copyBtn.title = "复制全部回复";
      copyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        // 收集回合内所有文本（思考 + 工具调用 + 正文）
        const parts: string[] = [];
        turnEl.querySelectorAll(".ui-comp-thinking-body, .ui-comp-content, .ui-tool-row").forEach((el) => {
          const text = (el as HTMLElement).textContent?.trim();
          if (text) parts.push(text);
        });
        const fullText = parts.join("\n\n");
        navigator.clipboard.writeText(fullText).then(() => {
          copyBtn.innerHTML = svgCopied();
          copyBtn.addClass("copied");
          setTimeout(() => {
            copyBtn.innerHTML = svgCopy();
            copyBtn.removeClass("copied");
          }, 1500);
        }).catch(() => {
          // fallback for insecure contexts
          const ta = document.createElement("textarea");
          ta.value = fullText;
          ta.style.position = "fixed";
          ta.style.left = "-9999px";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          copyBtn.innerHTML = svgCopied();
          copyBtn.addClass("copied");
          setTimeout(() => {
            copyBtn.innerHTML = svgCopy();
            copyBtn.removeClass("copied");
          }, 1500);
        });
      });
    }
  }
}

// ─── Waiting indicator ───

export function showWaitingIndicator(messagesContainer: HTMLElement): void {
  removeWaitingIndicator(messagesContainer);
  const el = messagesContainer.createDiv({ cls: "ui-waiting" });
  el.createSpan({ cls: "ui-waiting-dot" });
  el.createSpan({ cls: "ui-waiting-dot" });
  el.createSpan({ cls: "ui-waiting-dot" });
  forceScrollToBottom(messagesContainer);
}

export function removeWaitingIndicator(messagesContainer: HTMLElement): void {
  messagesContainer.querySelectorAll(".ui-waiting").forEach(el => el.remove());
}

const pendingScrolls = new WeakSet<HTMLElement>();
const autoScrollEnabled = new WeakMap<HTMLElement, boolean>();
const scrollListenersBound = new WeakSet<HTMLElement>();
const SCROLL_THRESHOLD = 80; // px from bottom to consider "at bottom"

/** Bind a scroll listener so we know when the user has scrolled up */
function ensureScrollListener(messagesContainer: HTMLElement): void {
  if (scrollListenersBound.has(messagesContainer)) return;
  scrollListenersBound.add(messagesContainer);
  autoScrollEnabled.set(messagesContainer, true);
  messagesContainer.addEventListener('scroll', () => {
    const el = messagesContainer;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_THRESHOLD;
    autoScrollEnabled.set(el, atBottom);
  }, { passive: true });
}

export function scrollToBottom(messagesContainer: HTMLElement): void {
  if (!messagesContainer.isConnected) return;
  ensureScrollListener(messagesContainer);
  // Don't auto-scroll if user has scrolled up
  if (autoScrollEnabled.get(messagesContainer) === false) return;
  if (pendingScrolls.has(messagesContainer)) return;
  pendingScrolls.add(messagesContainer);
  requestAnimationFrame(() => {
    pendingScrolls.delete(messagesContainer);
    if (!messagesContainer.isConnected) return;
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  });
}

/** Force-scroll to bottom (e.g. on user message send) — ignores scroll position */
export function forceScrollToBottom(messagesContainer: HTMLElement): void {
  if (!messagesContainer.isConnected) return;
  ensureScrollListener(messagesContainer);
  autoScrollEnabled.set(messagesContainer, true);
  if (pendingScrolls.has(messagesContainer)) return;
  pendingScrolls.add(messagesContainer);
  requestAnimationFrame(() => {
    pendingScrolls.delete(messagesContainer);
    if (!messagesContainer.isConnected) return;
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  });
}

// ─── ToolCard rendering (expanded detail view) ───

export function renderToolCard(toolName: string, input: Record<string, unknown>, status: 'running' | 'success' | 'error'): HTMLElement {
  const card = document.createElement('div');
  card.className = 'tool-card';
  const header = card.createDiv({ cls: 'tool-card-header' });
  header.createSpan({ text: toolName, cls: 'tool-card-name' });
  header.createSpan({ text: status, cls: `tool-status-icon ${status}` });
  const body = card.createDiv({ cls: 'tool-card-body' });
  body.textContent = JSON.stringify(input, null, 2);
  return card;
}

// ─── Re-export icons for convenience ───

export { svgLoader, svgCheckCircle, svgXCircle, svgRefreshCw, svgCopy, svgCopied } from "./ui-icons";
