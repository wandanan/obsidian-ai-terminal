// ui-components.ts — DOM 组件渲染辅助函数

import { getToolIcon } from "./ui-icons";
import { renderMarkdown, renderMarkdownChunked, CHUNKED_THRESHOLD, escapeHtml, bindCodeCopyButtons } from "./ui-markdown";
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

export function startAITurn(messagesContainer: HTMLElement, toolName: string, turnSlots: TurnSlots): HTMLElement {
  const turn = messagesContainer.createDiv({ cls: "ui-ai-turn" });
  const label = turn.createDiv({ cls: "ui-ai-turn-label" });
  label.textContent = toolName;

  // 三层固定结构：始终占据空间，切换 visibility 而非 display
  turnSlots.chainEl = turn.createDiv({ cls: "ui-turn-chain-slot" });
  turnSlots.statusEl = turn.createDiv({ cls: "ui-turn-status-slot" });
  turnSlots.thinkingBodyEl = turn.createDiv({ cls: "ui-turn-thinking-slot" });

  forceScrollToBottom(messagesContainer);
  return turn;
}

export interface TurnSlots {
  chainEl: HTMLElement | null;
  statusEl: HTMLElement | null;
  thinkingBodyEl: HTMLElement | null;
}

export function renderStatusWord(statusEl: HTMLElement | null, visible: boolean): void {
  if (!statusEl) return;
  if (visible) {
    statusEl.innerHTML = `<span class="ui-stream-status-spinner">⣾</span> <span class="ui-stream-status-word">Contemplating…</span>`;
  } else {
    statusEl.innerHTML = "&nbsp;";
  }
}

export function setThinkingActive(bodyEl: HTMLElement | null, active: boolean): void {
  if (!bodyEl) return;
  if (active) {
    bodyEl.setAttribute("data-active", "true");
  } else {
    bodyEl.removeAttribute("data-active");
  }
}

/** AI 输出完成后调用，允许用户滚轮翻阅思考内容 */
export function setThinkingScrollable(bodyEl: HTMLElement | null, scrollable: boolean): void {
  if (!bodyEl) return;
  if (scrollable) {
    bodyEl.setAttribute('data-scrollable', 'true');
  } else {
    bodyEl.removeAttribute('data-scrollable');
  }
}

// ─── Three independent visual components ───

// Lerp 滚动引擎 — 永不停止的 RAF 循环（与参考一致）
// 支持鼠标滚轮手动翻阅
interface LerpState { y: number; target: number; raf: number; userOffset: number; autoTarget: number; manual: boolean; }
const _lerpState = new WeakMap<HTMLElement, LerpState>();

function ensureLerpLoop(canvas: HTMLElement): void {
  let st = _lerpState.get(canvas);
  if (!st) {
    st = { y: 0, target: 0, raf: 0, userOffset: 0, autoTarget: 0, manual: false };
    _lerpState.set(canvas, st);
  }
  if (st.raf) return;
  function tick() {
    const s = _lerpState.get(canvas);
    if (!s || !canvas.isConnected) { st!.raf = 0; return; }
    const effective = s.manual ? s.autoTarget + s.userOffset : s.target;
    const dist = effective - s.y;
    s.y += dist * 0.1;
    canvas.style.transform = `translate3d(0, ${s.y}px, 0)`;
    if (Math.abs(dist) > 0.05) {
      s.raf = requestAnimationFrame(tick);
    } else {
      s.y = effective;
      s.raf = 0;  // stop when converged, restarts on next content push
    }
  }
  st.raf = requestAnimationFrame(tick);
}

function bindWheelScroll(canvas: HTMLElement, slot: HTMLElement): void {
  if (slot.hasAttribute('data-wheel-bound')) return;
  slot.setAttribute('data-wheel-bound', 'true');

  slot.addEventListener('wheel', (e) => {
    // 仅在 AI 输出完成后允许滚轮翻阅
    if (slot.getAttribute('data-scrollable') !== 'true') return;
    const st = _lerpState.get(canvas);
    if (!st) return;
    e.preventDefault();

    // 首次滚轮：记录当前 autoTarget，切换到手动模式
    if (!st.manual) {
      st.manual = true;
      st.autoTarget = st.target;  // 冻结自动目标
      st.userOffset = 0;
    }

    // 滚轮向上 → userOffset 增大 → 内容上滚（看更早的）
    // 滚轮向下 → userOffset 减小 → 内容下滚（看更新的）
    st.userOffset += e.deltaY * 0.5;
    // 限制范围：0（最新内容/底部）到 -st.autoTarget（最早内容/顶部）
    const maxUp = -st.autoTarget;
    st.userOffset = Math.max(0, Math.min(maxUp, st.userOffset));

    // 3 秒无滚轮操作后恢复自动跟底
    clearTimeout((slot as any)._wheelTimeout);
    (slot as any)._wheelTimeout = setTimeout(() => {
      st.manual = false;
      st.userOffset = 0;
    }, 3000);
  }, { passive: false });

  // 鼠标离开时恢复自动模式
  slot.addEventListener('mouseleave', () => {
    const st = _lerpState.get(canvas);
    if (st && st.manual) {
      clearTimeout((slot as any)._wheelTimeout);
      st.manual = false;
      st.userOffset = 0;
    }
  });
}

export function renderThinking(
  _turnEl: HTMLElement,
  thinkingBodyEl: HTMLElement | null,
  text: string
): void {
  if (!thinkingBodyEl) return;
  thinkingBodyEl.style.visibility = "visible";

  // 获取或创建滚动画布
  let canvas = thinkingBodyEl.querySelector('.ui-turn-thinking-canvas') as HTMLElement | null;
  if (!canvas) {
    canvas = document.createElement('div');
    canvas.className = 'ui-turn-thinking-canvas';
    thinkingBodyEl.appendChild(canvas);
    bindWheelScroll(canvas, thinkingBodyEl);
  }

  // 逐行更新：已有行刷新内容，新行追加
  const newLines = text.split('\n');
  const existingLines = canvas.querySelectorAll('.log-line');

  for (let i = 0; i < newLines.length; i++) {
    if (!newLines[i].trim()) continue;
    if (i < existingLines.length) {
      // 流式更新：刷新已有行的最新内容
      (existingLines[i] as HTMLElement).textContent = newLines[i];
    } else {
      const line = document.createElement('div');
      line.className = 'log-line';
      line.textContent = newLines[i];
      canvas.appendChild(line);
    }
  }

  // 清理旧行（最多保留 60 行）
  // NOTE: querySelectorAll returns a STATIC NodeList — its length doesn't
  // update when elements are removed. Use a live HTMLCollection instead.
  while (canvas.children.length > 60) {
    canvas.firstChild?.remove();
  }

  // 合并极短孤行：首行 <8 字符且被第二行前缀包含时移除
  const lines = canvas.children;
  if (lines.length >= 2) {
    const first = lines[0] as HTMLElement;
    const second = lines[1] as HTMLElement;
    const ft = (first.textContent || '').trim();
    const st = (second.textContent || '').trim();
    if (ft.length < 8 && st.startsWith(ft)) {
      first.remove();
    }
  }

  // Lerp scroll target — estimate canvas height from line count
  // instead of reading offsetHeight/scrollHeight (forced reflow).
  // Slot: height 106px (CSS). Canvas: font 11px × 1.5 line-height + 30px padding.
  const canvasH = canvas.children.length * 16.5 + 30;
  const viewH = 106; // thinking slot CSS fixed height
  const st = _lerpState.get(canvas);
  if (st) {
    const newTarget = canvasH > viewH ? viewH - canvasH - 15 : 0;
    st.target = newTarget;
    if (!st.manual) {
      st.autoTarget = newTarget;
    }
  }
  ensureLerpLoop(canvas);
}

// 创建工具链连接器（呼吸流光 + CSS 变量随机化周期/相位）
function createConnector(container: HTMLElement): void {
  const conn = container.createDiv({ cls: "tool-connector" });
  const dur = (Math.random() * 8 + 2).toFixed(1);       // 2-10s 随机周期
  const del = -(Math.random() * parseFloat(dur)).toFixed(1); // 随机负延迟
  conn.style.setProperty('--breathe-dur', `${dur}s`);
  conn.style.setProperty('--breathe-del', `${del}s`);
  setTimeout(() => conn.addClass("active"), 50);
}

// O(1) 工具名 → 节点映射，避免每 delta 扫描子节点
const _toolNodeMap = new WeakMap<HTMLElement, Map<string, HTMLElement>>();

export function renderToolCallNow(
  chainEl: HTMLElement,
  toolName: string,
  _partialInput: string,
  currentToolRowRef: { el: HTMLElement | null }
): void {
  if (!chainEl.classList.contains("tool-chain")) {
    chainEl.addClass("tool-chain");
  }

  let map = _toolNodeMap.get(chainEl);
  if (!map) { map = new Map(); _toolNodeMap.set(chainEl, map); }

  const existingNode = map.get(toolName);
  if (existingNode && existingNode.isConnected) {
    existingNode.removeClass("ui-tool-row-done");
    existingNode.addClass("processing");
    const status = existingNode.querySelector(".ui-tool-status");
    if (status) status.innerHTML = "";
    currentToolRowRef.el = existingNode;
    return;
  }

  // 新工具入链：连接器 + 节点
  if (map.size > 0) {
    createConnector(chainEl);
  }
  const row = chainEl.createDiv({ cls: "ui-tool-row node processing" });
  row.setAttribute("data-tool-name", toolName);
  map.set(toolName, row);
  const icon = getToolIcon(toolName);
  row.innerHTML = `<span class="ui-tool-row-icon">${icon}</span> <span class="ui-tool-row-name">${escapeHtml(toolName)}</span> <span class="ui-tool-status"></span>`;
  currentToolRowRef.el = row;
  requestAnimationFrame(() => row.addClass("visible"));
}

export function renderContent(compRef: { el: HTMLElement | null }, turnEl: HTMLElement, text: string): void {
  turnEl.querySelectorAll(".ui-ai-turn-dots").forEach(el => el.remove());

  if (!compRef.el) {
    compRef.el = turnEl.createDiv({ cls: "ui-comp ui-comp-content" });
  }

  if (text.length < CHUNKED_THRESHOLD) {
    // Small text: synchronous rendering is fast enough (<~3ms)
    compRef.el.innerHTML = renderMarkdown(text);
    bindCodeCopyButtons(compRef.el);
  } else {
    // Large text: chunked rendering across rAF frames to avoid jank
    const targetEl = compRef.el;
    renderMarkdownChunked(text, (html) => {
      if (targetEl.isConnected) {
        targetEl.innerHTML = html;
        bindCodeCopyButtons(targetEl);
      }
    });
  }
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

const _lastScrollCheck = new WeakMap<HTMLElement, number>();

/** Bind a scroll listener so we know when the user has scrolled up */
function ensureScrollListener(messagesContainer: HTMLElement): void {
  if (scrollListenersBound.has(messagesContainer)) return;
  scrollListenersBound.add(messagesContainer);
  autoScrollEnabled.set(messagesContainer, true);
  messagesContainer.addEventListener('scroll', () => {
    // Throttle: layout reads (scrollHeight/clientHeight) are expensive on large DOM
    const now = performance.now();
    const last = _lastScrollCheck.get(messagesContainer) || 0;
    if (now - last < 150) return;
    _lastScrollCheck.set(messagesContainer, now);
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
