// ui-styles.ts — UI Mode 样式注入
// Eastern Minimal 主题系统：调用 loadThemeTokens() 注入设计令牌，然后定义组件样式。
// 所有颜色/间距/圆角均使用 CSS 变量，不硬编码。

import { loadThemeTokens } from "./theme/tokens";

export function loadStyles(doc: Document): void {
  // 先注入设计令牌（幂等）
  loadThemeTokens(doc);

  // 注入组件样式（幂等）
  const id = "ai-terminal-ui-styles";
  const existing = doc.getElementById(id) as HTMLStyleElement | null;
  if (existing) {
    existing.textContent = CSS_CONTENT;
    return;
  }
  const style = doc.createElement("style");
  style.id = id;
  style.textContent = CSS_CONTENT;
  doc.head.appendChild(style);
}

const CSS_CONTENT = `
/* ═══════════════════════════════════════════════
   Eastern Minimal — Component Styles
   所有值引用 Layer 0-3 CSS 变量（由 tokens.ts 注入）
   ═══════════════════════════════════════════════ */

/* ─── Container ─── */
.ai-terminal-ui-mode {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-bg);
  font-family: var(--font-body);
  font-size: var(--text-base);
  color: var(--color-text);
}

/* ─── Top Bar ─── */
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--top-bar-height);
  padding: 0 var(--space-md);
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.top-bar-left {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

/* Agent badge: signal dot + name */
.agent-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-accent);
  letter-spacing: var(--tracking-wide);
  white-space: nowrap;
}

.signal-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-text-muted);
  flex-shrink: 0;
  transition: background 0.3s ease, box-shadow 0.3s ease;
}

.signal-dot.connected {
  background: var(--color-success);
  box-shadow: 0 0 4px var(--color-success);
}

/* Mode switcher: two-tab toggle */
.mode-switcher {
  display: flex;
  gap: 2px;
  background: var(--color-surface-hover);
  border-radius: var(--radius-md);
  padding: 2px;
}

.mode-btn {
  padding: 4px 12px;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.mode-btn:hover {
  color: var(--color-text-secondary);
}

.mode-btn.active {
  background: var(--color-bg);
  color: var(--color-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

/* Top bar right actions */
.top-bar-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.icon-btn {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}

.icon-btn:hover {
  color: var(--color-text);
  background: var(--color-surface-hover);
}

/* ─── Context Section ─── */
.context-section {
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  padding: var(--space-md);
  flex-shrink: 0;
}

.note-type-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-accent);
  padding: 2px var(--space-sm);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  letter-spacing: var(--tracking-wide);
  margin-bottom: var(--space-sm);
}

.action-row {
  display: flex;
  flex-wrap: nowrap; overflow-x: auto;
  gap: var(--space-xs);
}

.action-btn {
  padding: 4px var(--space-sm);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-text-secondary);
  background: var(--color-surface-hover);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.action-btn:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.action-btn:active {
  transform: scale(0.97);
}

.action-btn.loading {
  opacity: 0.6;
  pointer-events: none;
}

/* ─── Chat Area ─── */
.chat-area {
  flex: 1;
  overflow: hidden;  /* 严格裁剪第4行 */
  padding: var(--space-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  user-select: text;
  -webkit-user-select: text;
}

.chat-area * {
  user-select: text;
  -webkit-user-select: text;
}

/* ─── Message Bubble (generic) ─── */
.msg-bubble {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-sm);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  color: var(--color-text);
  word-break: break-word;
}

/* ─── User Message ─── */
.ui-user-msg {
  display: flex;
  justify-content: flex-end;
  animation: slide-up 0.2s var(--ease-spring);
}

.ui-user-bubble {
  max-width: 78%;
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md) var(--radius-md) var(--radius-sm) var(--radius-md);
  background: var(--color-accent-soft);
  border: 1px solid rgba(201, 100, 66, 0.2);
  color: var(--color-text);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  word-break: break-word;
}

/* ─── AI Message ─── */
.msg-ai {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
}

/* ─── AI Turn ─── */
.ui-ai-turn {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  max-width: 92%;
  animation: slide-up 0.25s var(--ease-spring);
}

.ui-ai-turn-label {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-text-muted);
  padding-left: var(--space-xs);
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.ui-ai-turn-dots {
  display: inline-flex;
  gap: 3px;
}

.ui-ai-turn-dots span {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--color-text-muted);
  display: inline-block;
  animation: ui-pulse 1.4s infinite ease-in-out;
}

.ui-ai-turn-dots span:nth-child(2) { animation-delay: 0.2s; }
.ui-ai-turn-dots span:nth-child(3) { animation-delay: 0.4s; }

/* 复制全部按钮 */
.ui-turn-copy-btn {
  position: absolute;
  top: 0;
  right: -4px;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  opacity: 0;
  transition: opacity 0.15s ease, color 0.15s ease;
  padding: 0;
}
.ui-ai-turn:hover .ui-turn-copy-btn {
  opacity: 1;
}
.ui-turn-copy-btn:hover {
  color: var(--color-text);
  background: var(--color-surface-hover);
}
.ui-turn-copy-btn.copied {
  color: var(--color-success);
  opacity: 1;
}
.ui-turn-copy-btn svg {
  width: 14px;
  height: 14px;
  display: block;
}

/* ─── Component Base ─── */
.ui-comp {
  position: relative;
}

/* ─── Thinking Block ─── */
.ui-comp-thinking {
  border-left: 2px solid var(--color-text-muted);
  padding-left: var(--space-sm);
  margin-left: 2px;
}

.ui-comp-thinking-header {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  cursor: pointer;
  padding: 3px 0;
  user-select: none !important;
  -webkit-user-select: none !important;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-style: italic;
  transition: color 0.15s ease;
}

.ui-comp-thinking-header:hover {
  color: var(--color-text-secondary);
}

.ui-comp-thinking-header svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  opacity: 0.6;
}

.ui-comp-thinking-title {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  font-style: italic;
  letter-spacing: var(--tracking-wide);
}

.ui-comp-thinking-toggle {
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  transition: transform 0.2s var(--ease-spring);
  opacity: 0.5;
}

.ui-comp-thinking-header[data-open="true"] .ui-comp-thinking-toggle {
  transform: rotate(180deg);
}

.ui-comp-thinking-body {
  margin-top: 6px;
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  background: linear-gradient(135deg,
    rgba(184, 106, 76, 0.03) 0%,
    var(--color-surface) 100%
  );
  border-left: 2px solid rgba(184, 106, 76, 0.3);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-muted);
  white-space: pre-wrap;
  height: 78px;  /* 固定 3 行高度，避免页面跳动 */
  overflow: hidden;  /* 严格裁剪第4行 */
  font-family: var(--font-mono);
  position: relative;
}
/* 思考内容末尾流式光标 */
.ui-comp-thinking[data-active="true"] .ui-comp-thinking-body::after {
  content: "";
  display: inline-block;
  width: 6px; height: 13px;
  background: rgba(184, 106, 76, 0.7);
  margin-left: 2px;
  vertical-align: text-bottom;
  animation: blink 0.8s infinite;
}

/* ─── Tool Call Cards ─── */
/* ═══ 工具链动效组件 (Tool Chain Growth Animation) ═══ */
/* ═══ 工具链动效组件 (Tool Chain Growth Animation) ═══ */
/* ═══ 三段固定布局：工具链 → 状态词 → 思考内容 ═══ */
.ui-turn-chain-slot {
  min-height: 22px;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 0;
}
.ui-turn-status-slot {
  display: none;
  min-height: 18px;
  font-size: 11px;
  color: var(--color-text-faint);
  font-family: var(--font-mono);
  padding: 2px 0;
}
.ui-turn-thinking-slot {
  display: none;
  margin-top: 4px;
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  background: linear-gradient(135deg,
    rgba(184, 106, 76, 0.03) 0%,
    var(--color-surface) 100%
  );
  border-left: 2px solid rgba(184, 106, 76, 0.3);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-muted);
  white-space: pre-wrap;
  height: 78px;
  overflow: hidden;
  font-family: var(--font-mono);
  position: relative;
}
.ui-turn-thinking-slot[data-active="true"]::after {
  content: "";
  display: inline-block;
  width: 6px; height: 13px;
  background: rgba(184, 106, 76, 0.7);
  margin-left: 2px;
  vertical-align: text-bottom;
  animation: blink 0.8s infinite;
}
.ui-stream-status-spinner { display: inline-flex; align-items: center; margin-right: 4px; }
.ui-stream-status-spinner svg { width: 12px; height: 12px; }
.ui-stream-status-word { color: var(--color-text-muted); }
.ui-stream-status-meta { color: var(--color-text-faint); margin-left: 4px; }

/* ── 工具链 ── */
.ui-comp-tools.tool-chain {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 0;
}

/* ── 节点基础：每行最多 4 个 ── */
.ui-tool-row.node {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-family: var(--font-mono);
  background: var(--color-surface-hover);
  color: var(--color-text-muted);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  position: relative;
  overflow: hidden;
  flex: 0 0 auto;
  max-width: calc(25% - 6px);
  min-width: 0;
  opacity: 0;
  transform: translateX(-10px) skewX(-10deg);
  animation: node-enter 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.2) forwards;
  animation-delay: var(--delay, 0s);
}
/* 节点文本截断 */
.ui-tool-row.node .ui-tool-row-name { font-weight: 600; color: inherit; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ui-tool-row.node .ui-tool-row-params { display: none; }
.ui-tool-row.node .ui-tool-row-icon { width: 12px; height: 12px; flex-shrink: 0; }
.ui-tool-row.node .ui-tool-status { margin-left: 2px; flex-shrink: 0; }

/* 扫描光效 */
.ui-tool-row.node::after {
  content: '';
  position: absolute;
  top: 0; left: -100%; width: 50%; height: 100%;
  background: linear-gradient(90deg, transparent, rgba(184, 106, 76, 0.35), transparent);
  transform: skewX(-20deg);
  animation: node-scan 0.6s ease-out forwards;
  animation-delay: calc(var(--delay, 0s) + 0.1s);
}

/* ═══ 两种动效 ═══ */
@keyframes node-enter {
  0%   { opacity: 0; transform: translateX(-15px) skewX(-15deg); border-color: #B86A4C; }
  70%  { opacity: 1; transform: translateX(2px) skewX(5deg); border-color: #B86A4C; }
  100% { opacity: 1; transform: translateX(0) skewX(0); }
}
.ui-tool-row.node.reuse {
  animation: node-reuse 0.35s ease-out forwards;
  animation-delay: 0s;
}
@keyframes node-reuse {
  0%   { box-shadow: 0 0 0 rgba(184, 106, 76, 0); }
  50%  { box-shadow: 0 0 12px rgba(184, 106, 76, 0.5); border-color: #B86A4C; }
  100% { box-shadow: 0 0 0 rgba(184, 106, 76, 0); }
}

/* ── 连线与锚点 ── */
.tool-connector {
  display: flex; align-items: center; position: relative;
  width: 20px; height: 12px; flex-shrink: 0;
  opacity: 0;
  animation: fade-in 0.01s forwards;
  animation-delay: var(--delay, 0s);
}
.conn-line {
  height: 1px; background: var(--color-border); width: 0;
  animation: grow-line 0.2s linear forwards;
  animation-delay: calc(var(--delay, 0s) - 0.1s);
}
.conn-photon {
  position: absolute; left: 0; top: 50%; transform: translateY(-50%);
  width: 6px; height: 2px; background: var(--color-accent);
  box-shadow: 0 0 6px var(--color-accent); opacity: 0;
  animation: photon-shoot 0.3s linear forwards;
  animation-delay: calc(var(--delay, 0s) - 0.1s);
}
.conn-dot {
  width: 4px; height: 4px; background: var(--color-border);
  position: absolute; right: 0;
  transform: rotate(45deg) scale(0);
  animation: pop-dot 0.2s forwards;
  animation-delay: calc(var(--delay, 0s) + 0.1s);
}

/* ── 状态覆盖 ── */
.ui-tool-row.node.success {
  animation: node-enter 0.4s forwards, color-success 0.3s forwards;
  animation-delay: var(--delay, 0s), calc(var(--delay, 0s) + 0.4s);
}
.ui-tool-row.node.success .ui-tool-row-icon svg { color: var(--color-success); }
.ui-tool-row.node.error {
  animation: node-enter 0.4s forwards, color-error 0.4s forwards;
  animation-delay: var(--delay, 0s), calc(var(--delay, 0s) + 0.4s);
}
.ui-tool-row.node.error .ui-tool-row-icon svg { color: var(--color-error); }
.ui-tool-row.node.processing {
  color: #B86A4C;
  border-color: rgba(184, 106, 76, 0.5);
  background: rgba(184, 106, 76, 0.04);
  animation: node-enter 0.4s forwards, pulse-copper 1.5s infinite alternate;
  animation-delay: var(--delay, 0s), calc(var(--delay, 0s) + 0.4s);
}
.ui-tool-row.node.processing .cursor {
  display: inline-block; width: 5px; height: 12px;
  background: #B86A4C; margin-left: 3px;
  animation: blink 0.8s infinite; flex-shrink: 0;
}

/* ── 已完成（不消失） ── */
.ui-tool-row.ui-tool-row-done {
  opacity: 0.6; background: transparent; border-color: transparent; padding: 2px 6px;
}
.ui-tool-row.ui-tool-row-done:hover { opacity: 0.9; background: var(--color-surface-hover); border-radius: 4px; }
.ui-tool-row.ui-tool-row-done .ui-tool-row-params,
.ui-tool-row.ui-tool-row-done .ui-tool-row-icon { display: none; }
.ui-tool-row.ui-tool-row-done .ui-tool-row-name { font-weight: 500; font-size: 10px; color: var(--color-text-muted); }
.ui-tool-row.ui-tool-row-done .ui-tool-status svg { width: 10px; height: 10px; }

/* ── 所有关键帧 ── */
@keyframes node-scan { 0% { left: -100%; } 100% { left: 200%; } }
@keyframes grow-line { to { width: 100%; } }
@keyframes photon-shoot { 0% { left: 0; opacity: 1; } 80% { opacity: 1; } 100% { left: 100%; opacity: 0; } }
@keyframes pop-dot {
  0% { transform: rotate(45deg) scale(0); background: var(--color-accent); box-shadow: 0 0 6px var(--color-accent); }
  100% { transform: rotate(45deg) scale(1); background: var(--color-border); box-shadow: none; }
}
@keyframes color-success { to { color: var(--color-text); border-color: rgba(106, 154, 114, 0.35); background: rgba(106, 154, 114, 0.04); } }
@keyframes color-error {
  0% { transform: translateX(0); } 20% { transform: translateX(-3px); border-color: var(--color-error); }
  40% { transform: translateX(3px); } 60% { transform: translateX(-2px); }
  80% { transform: translateX(2px); }
  100% { transform: translateX(0); color: var(--color-text); border-color: rgba(190, 88, 83, 0.35); background: rgba(190, 88, 83, 0.04); }
}
@keyframes pulse-copper { to { box-shadow: 0 0 10px rgba(184, 106, 76, 0.12); border-color: #B86A4C; } }
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
@keyframes fade-in { to { opacity: 1; } }

.ui-status-done { color: var(--color-success); }
.ui-status-error { color: var(--color-error); }
.ui-tool-summary {
  padding: 2px 0 2px 30px;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

.ui-tool-summary-name {
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
}

.ui-tool-summary-meta {
  margin-left: var(--space-xs);
  opacity: 0.7;
}

/* Tool card (expanded detail view) */
.tool-card {
  background: var(--color-surface-hover);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  padding: var(--space-sm);
}

.tool-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.tool-card-body {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  max-height: 200px;
  overflow: auto;
  margin-top: var(--space-xs);
}

.tool-status-icon {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tool-status-icon.running {
  color: var(--color-warning);
  animation: ui-pulse 1.5s ease-in-out infinite;
}

.tool-status-icon.success {
  color: var(--color-success);
}

.tool-status-icon.error {
  color: var(--color-error);
}

.tool-status-icon.pending {
  color: var(--color-text-muted);
}

/* ─── Content (Markdown) ─── */
.ui-comp-content {
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  color: var(--color-text);
  word-break: break-word;
}

.md-para-gap {
  height: var(--space-xs);
}

.ui-comp-content:empty { display: none; }

/* Markdown elements */
.md-h1 {
  font-family: var(--font-heading);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  margin: var(--space-md) 0 var(--space-sm);
  color: var(--color-text);
  letter-spacing: var(--tracking-tight);
  line-height: var(--leading-tight);
}

.md-h2 {
  font-family: var(--font-heading);
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  margin: var(--space-md) 0 var(--space-xs);
  color: var(--color-text);
  letter-spacing: var(--tracking-tight);
  line-height: var(--leading-tight);
  border-bottom: 1px solid var(--color-border);
  padding-bottom: var(--space-xs);
}

.md-h3 {
  font-family: var(--font-heading);
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  margin: var(--space-sm) 0 var(--space-xs);
  color: var(--color-text);
  line-height: var(--leading-tight);
}

.md-code-block {
  margin: var(--space-sm) 0;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
}

.md-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-sm) var(--space-md);
  background: var(--color-surface-hover);
  border-bottom: 1px solid var(--color-border);
}

.md-code-lang {
  font-size: var(--text-xs);
  text-transform: uppercase;
  color: var(--color-text-muted);
  letter-spacing: var(--tracking-widest);
  font-family: var(--font-mono);
  font-weight: var(--weight-medium);
}

.md-code-copy {
  padding: 2px var(--space-sm);
  font-size: var(--text-xs);
  border-radius: var(--radius-sm);
  background: transparent;
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}

.md-code-copy:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.md-code-block pre {
  margin: 0;
  padding: var(--space-md);
  overflow-x: auto;
  font-size: var(--text-xs);
  line-height: var(--leading-relaxed);
}

.md-code-block code {
  font-family: var(--font-mono);
  background: transparent;
}

.md-inline-code {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background: var(--color-surface-hover);
  padding: 2px var(--space-sm);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
}

.md-blockquote {
  margin: var(--space-sm) 0;
  padding: var(--space-sm) var(--space-md);
  border-left: 3px solid var(--color-accent);
  background: var(--color-surface-hover);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  color: var(--color-text-muted);
  font-style: italic;
}

.md-list-item {
  padding-left: var(--space-lg);
  position: relative;
  margin: 2px 0;
}

.md-list-bullet {
  position: absolute;
  left: 2px;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  top: 2px;
}

.md-list-num {
  position: absolute;
  left: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-family: var(--font-mono);
}

.md-hr {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: var(--space-md) 0;
}

.md-table {
  width: 100%;
  border-collapse: collapse;
  margin: var(--space-md) 0;
  font-size: var(--text-xs);
}

.md-table th,
.md-table td {
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--color-border);
  text-align: left;
}

.md-table th {
  background: var(--color-surface-hover);
  font-weight: var(--weight-semibold);
  font-size: var(--text-xs);
}

.md-table tr:nth-child(even) {
  background: var(--color-surface);
}

.md-link {
  color: var(--color-accent);
  text-decoration: none;
  border-bottom: 1px solid rgba(201, 100, 66, 0.2);
  transition: border-color 0.15s ease;
}

.md-link:hover {
  border-bottom-color: var(--color-accent);
}

.md-task-box {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-sm);
  margin-right: var(--space-xs);
  vertical-align: middle;
  position: relative;
  top: -1px;
}

.md-task-checked {
  background: var(--color-accent);
  border-color: var(--color-accent);
}

.md-task-checked::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 1px;
  width: 4px;
  height: 8px;
  border: solid #fff;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}

/* ─── Waiting Indicator ─── */
.ui-waiting {
  display: flex;
  gap: var(--space-xs);
  padding: var(--space-md) var(--space-xs);
  align-items: center;
}

.ui-waiting-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-text-muted);
  animation: ui-pulse 1.4s infinite ease-in-out;
}

.ui-waiting-dot:nth-child(2) { animation-delay: 0.2s; }
.ui-waiting-dot:nth-child(3) { animation-delay: 0.4s; }

/* ─── System Message ─── */
.ui-system-msg {
  text-align: center;
  padding: var(--space-sm) var(--space-md);
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  background: var(--color-surface);
  border-radius: var(--radius-sm);
  align-self: center;
  max-width: 80%;
  line-height: var(--leading-relaxed);
}

/* ─── Input Zone ─── */
.input-zone {
  position: relative;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  flex-shrink: 0;
}

.input-toolbar {
  display: flex;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-md);
}

.tool-btn {
  padding: 3px 8px;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  color: var(--color-text-muted);
  background: transparent;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.tool-btn:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.tool-btn.active {
  background: var(--color-accent-soft);
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* Capability popup */
.cap-popup {
  display: none;
  position: absolute;
  bottom: 100%;
  left: var(--space-md);
  width: var(--cap-popup-width);
  max-height: var(--cap-popup-max-height);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
  overflow: hidden;  /* 严格裁剪第4行 */
  z-index: 100;
}

.cap-popup.show {
  display: flex;
  flex-direction: column;
  animation: slide-up 0.2s var(--ease-spring);
}

/* Slash / At menu */
.input-menu {
  display: none;
  position: absolute;
  bottom: 100%;
  left: var(--space-md);
  width: var(--menu-width);
  max-height: var(--menu-max-height);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  overflow: hidden;  /* 严格裁剪第4行 */
  z-index: 100;
}

.input-menu.show {
  display: flex;
  flex-direction: column;
}

.menu-item {
  padding: var(--space-sm) var(--space-md);
  cursor: pointer;
  transition: background 0.1s ease;
}

.menu-item:hover {
  background: var(--color-surface-hover);
}

.menu-item.highlighted {
  background: var(--color-accent-soft);
}

.menu-item-label {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-accent);
}

.menu-item-desc {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  margin-top: 2px;
}

/* Mention chips */
.input-mentions {
  display: flex;
  flex-wrap: nowrap; overflow-x: auto;
  gap: 4px;
  padding: 0 var(--space-md);
}

.mention-chip {
  display: inline-flex;
  align-items: center;
  background: var(--color-accent-soft);
  border: 1px solid rgba(201, 100, 66, 0.3);
  border-radius: var(--radius-sm);
  padding: 1px 6px;
  font-size: var(--text-xs);
  color: var(--color-accent);
}

.mention-chip-remove {
  cursor: pointer;
  margin-left: 4px;
  opacity: 0.7;
  transition: opacity 0.15s ease;
}

.mention-chip-remove:hover {
  opacity: 1;
}

/* Input bar */
.input-bar {
  display: flex;
  align-items: flex-end;
  padding: var(--space-sm) var(--space-md);
  gap: var(--space-sm);
}

.input-field {
  flex: 1;
  background: var(--color-surface-hover);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-sm);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-text);
  resize: none;
  max-height: 120px;
  outline: none;
  line-height: var(--leading-relaxed);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.input-field::placeholder {
  color: var(--color-text-muted);
}

.input-field:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent-soft);
}

.send-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--color-accent);
  color: #fff;
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.send-btn:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

.send-btn:active {
  transform: scale(0.95);
}

.send-btn.disabled {
  opacity: 0.4;
  cursor: not-allowed;
  pointer-events: none;
}

.send-btn.stop {
  background: var(--color-error);
  animation: ui-pulse 1.4s infinite ease-in-out;
}

.send-btn.stop:hover:not(:disabled) {
  opacity: 0.9;
  transform: translateY(-1px);
}


/* ─── Status indicator (shared) ─── */
.ui-status-connected {
  background: var(--color-success-soft);
  color: var(--color-success);
}

/* ─── Messages Container (legacy compat) ─── */
.ui-mode-messages {
  flex: 1;
  overflow: hidden;  /* 严格裁剪第4行 */
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  user-select: text;
  -webkit-user-select: text;
}

/* ─── Approval Card ─── */
.ui-approval-card {
  margin: var(--space-sm) 0;
  padding: var(--space-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-warning-soft);
  background: rgba(245, 158, 11, 0.04);
}

.ui-approval-header {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-warning);
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.ui-approval-header svg {
  width: 14px;
  height: 14px;
}

.ui-approval-params {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  margin-bottom: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  background: var(--color-surface);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  border: 1px solid var(--color-border);
}

.ui-approval-detail-toggle {
  font-size: var(--text-xs);
  padding: 2px var(--space-sm);
  border: none;
  background: transparent;
  color: var(--color-accent);
  cursor: pointer;
  margin-bottom: var(--space-xs);
  border-radius: var(--radius-sm);
  transition: background 0.15s ease;
}

.ui-approval-detail-toggle:hover {
  background: var(--color-surface-hover);
}

.ui-approval-detail {
  font-size: var(--text-xs);
  padding: var(--space-sm);
  background: var(--color-surface);
  border-radius: var(--radius-sm);
  overflow-x: auto;
  margin-bottom: var(--space-sm);
  border: 1px solid var(--color-border);
}

.ui-approval-detail pre {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  white-space: pre-wrap;
  word-break: break-all;
}

.ui-approval-actions {
  display: flex;
  gap: var(--space-sm);
  align-items: center;
  flex-wrap: nowrap; overflow-x: auto;
}

.ui-approval-btn {
  padding: var(--space-xs) var(--space-md);
  font-size: var(--text-xs);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  cursor: pointer;
  font-weight: var(--weight-medium);
  transition: all 0.15s ease;
}

.ui-approval-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.ui-approval-approve {
  background: var(--color-success-soft);
  color: var(--color-success);
  border-color: rgba(34, 197, 94, 0.25);
}

.ui-approval-approve:hover:not(:disabled) {
  background: rgba(34, 197, 94, 0.18);
  transform: translateY(-1px);
}

.ui-approval-reject {
  background: var(--color-error-soft);
  color: var(--color-error);
  border-color: rgba(239, 68, 68, 0.25);
}

.ui-approval-reject:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.18);
  transform: translateY(-1px);
}

.ui-approval-supplement {
  background: var(--color-surface-hover);
  color: var(--color-text);
  border-color: var(--color-border);
}

.ui-approval-supplement:hover:not(:disabled) {
  background: var(--color-surface);
  transform: translateY(-1px);
}

.ui-approval-status {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  margin-top: var(--space-xs);
  font-style: italic;
}

.ui-approval-approved {
  border-color: rgba(34, 197, 94, 0.2);
  background: rgba(34, 197, 94, 0.02);
}

.ui-approval-rejected {
  border-color: rgba(239, 68, 68, 0.2);
  background: rgba(239, 68, 68, 0.02);
}

.ui-approval-reexecuting {
  padding: var(--space-sm) var(--space-md);
  font-size: var(--text-xs);
  color: var(--color-accent);
  font-style: italic;
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.ui-supplement-wrapper {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
}

.ui-supplement-input {
  width: 100%;
  min-height: 56px;
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: var(--text-xs);
  resize: vertical;
  outline: none;
  font-family: var(--font-body);
  line-height: var(--leading-relaxed);
}

.ui-supplement-input:focus {
  border-color: var(--color-accent);
}

.ui-supplement-btn-row {
  display: flex;
  gap: var(--space-sm);
}

/* ─── Workflows Panel ─── */
.ui-workflows-popup {
  width: var(--cap-popup-width);
  max-height: var(--cap-popup-max-height);
  overflow: hidden;  /* 严格裁剪第4行 */
  padding: var(--space-sm);
  flex-direction: column;
  gap: var(--space-xs);
}

.ui-workflows-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-md);
}

.ui-workflow-item {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  cursor: pointer;
  transition: transform 0.15s var(--ease-spring),
              border-color 0.15s ease,
              box-shadow 0.15s ease;
}

.ui-workflow-item:hover {
  transform: translateY(-1px);
  border-color: var(--color-accent);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.ui-workflow-name {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-text);
  margin-bottom: 2px;
}

.ui-workflow-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.ui-workflow-desc {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ui-workflow-steps {
  flex-shrink: 0;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  color: var(--color-accent);
  letter-spacing: var(--tracking-wide);
}

/* ─── Streaming Status Bar ─── */
.ui-stream-status {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 2px;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  animation: slide-up 0.2s ease;
}

.ui-stream-status-spinner {
  display: flex;
  align-items: center;
  animation: ui-spin 2s linear infinite;
  opacity: 0.5;
}

.ui-stream-status-spinner svg {
  width: 12px;
  height: 12px;
  display: block;
}

.ui-stream-status-word {
  font-style: italic;
  color: var(--color-text-secondary);
}

.ui-stream-status-meta {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  opacity: 0.75;
}

/* ─── Status Bar ─── */
.status-bar {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

/* ═══════════════════════════════════════════════
   Animations
   ═══════════════════════════════════════════════ */

@keyframes slide-up {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes expand-in {
  from { opacity: 0; max-height: 0; }
  to   { opacity: 1; max-height: 500px; }
}

@keyframes ui-pulse {
  0%, 100% { opacity: 0.35; }
  50%      { opacity: 1; }
}

@keyframes ui-spin {
  to { transform: rotate(360deg); }
}

/* ═══════════════════════════════════════════════
   Scrollbar (thin, Eastern Minimal style)
   ═══════════════════════════════════════════════ */

.ai-terminal-ui-mode ::-webkit-scrollbar {
  width: 3px;
}

.ai-terminal-ui-mode ::-webkit-scrollbar-track {
  background: transparent;
}

.ai-terminal-ui-mode ::-webkit-scrollbar-thumb {
  background: var(--color-surface-hover);
  border-radius: 2px;
}

.ai-terminal-ui-mode ::-webkit-scrollbar-thumb:hover {
  background: var(--color-text-muted);
}

/* ─── Selection ─── */
.ai-terminal-ui-mode ::selection {
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
`;
