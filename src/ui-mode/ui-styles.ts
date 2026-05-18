// ui-styles.ts — UI Mode 样式注入
// Eastern Minimal 主题系统：调用 loadThemeTokens() 注入设计令牌，然后定义组件样式。
// 所有组件选择器均以 .ai-terminal-ui-mode 为前缀，避免与 Obsidian 主题冲突。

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
   所有选择器均以 .ai-terminal-ui-mode 为前缀，隔离 Obsidian 主题。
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
.ai-terminal-ui-mode .top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--top-bar-height);
  padding: 0 var(--space-md);
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.ai-terminal-ui-mode .top-bar-left {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

/* Agent badge: signal dot + name */
.ai-terminal-ui-mode .agent-badge {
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

.ai-terminal-ui-mode .signal-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-text-muted);
  flex-shrink: 0;
  transition: background 0.3s ease, box-shadow 0.3s ease;
}

.ai-terminal-ui-mode .signal-dot.connected {
  background: var(--color-success);
  box-shadow: 0 0 4px var(--color-success);
}

/* Mode switcher: two-tab toggle */
.ai-terminal-ui-mode .mode-switcher {
  display: flex;
  gap: 2px;
  background: var(--color-surface-hover);
  border-radius: var(--radius-md);
  padding: 2px;
}

.ai-terminal-ui-mode .mode-btn {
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

.ai-terminal-ui-mode .mode-btn:hover {
  color: var(--color-text-secondary);
}

.ai-terminal-ui-mode .mode-btn.active {
  background: var(--color-bg);
  color: var(--color-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

/* Top bar right actions */
.ai-terminal-ui-mode .top-bar-actions {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.ai-terminal-ui-mode .icon-btn {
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

.ai-terminal-ui-mode .icon-btn:hover {
  color: var(--color-text);
  background: var(--color-surface-hover);
}

/* ─── Context Section ─── */
.ai-terminal-ui-mode .context-section {
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  padding: var(--space-md);
  flex-shrink: 0;
}

.ai-terminal-ui-mode .note-type-badge {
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

.ai-terminal-ui-mode .action-row {
  display: flex;
  flex-wrap: nowrap; overflow-x: auto;
  gap: var(--space-xs);
}

.ai-terminal-ui-mode .action-btn {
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

.ai-terminal-ui-mode .action-btn:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.ai-terminal-ui-mode .action-btn:active {
  transform: scale(0.97);
}

.ai-terminal-ui-mode .action-btn.loading {
  opacity: 0.6;
  pointer-events: none;
}

/* ─── Chat Area ─── */
.ai-terminal-ui-mode .chat-area {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  user-select: text;
  -webkit-user-select: text;
}

.ai-terminal-ui-mode .chat-area * {
  user-select: text;
  -webkit-user-select: text;
}

/* ─── Message Bubble (generic) ─── */
.ai-terminal-ui-mode .msg-bubble {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-sm);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  color: var(--color-text);
  word-break: break-word;
}

/* ─── User Message ─── */
.ai-terminal-ui-mode .ui-user-msg {
  display: flex;
  justify-content: flex-end;
  animation: slide-up 0.2s var(--ease-spring);
}

.ai-terminal-ui-mode .ui-user-bubble {
  max-width: 78%;
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md) var(--radius-md) var(--radius-sm) var(--radius-md);
  background: var(--color-accent-soft);
  border: 1px solid var(--color-border-accent);
  color: var(--color-text);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  word-break: break-word;
}

/* ─── AI Message ─── */
.ai-terminal-ui-mode .msg-ai {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
}

/* ─── AI Turn ─── */
.ai-terminal-ui-mode .ui-ai-turn {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  max-width: 92%;
  animation: slide-up 0.25s var(--ease-spring);
}

.ai-terminal-ui-mode .ui-ai-turn-label {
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

.ai-terminal-ui-mode .ui-ai-turn-dots {
  display: inline-flex;
  gap: 3px;
}

.ai-terminal-ui-mode .ui-ai-turn-dots span {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--color-text-muted);
  display: inline-block;
  animation: ui-pulse 1.4s infinite ease-in-out;
}

.ai-terminal-ui-mode .ui-ai-turn-dots span:nth-child(2) { animation-delay: 0.2s; }
.ai-terminal-ui-mode .ui-ai-turn-dots span:nth-child(3) { animation-delay: 0.4s; }

/* 复制全部按钮 */
.ai-terminal-ui-mode .ui-turn-copy-btn {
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
.ai-terminal-ui-mode .ui-ai-turn:hover .ui-turn-copy-btn {
  opacity: 1;
}
.ai-terminal-ui-mode .ui-turn-copy-btn:hover {
  color: var(--color-text);
  background: var(--color-surface-hover);
}
.ai-terminal-ui-mode .ui-turn-copy-btn.copied {
  color: var(--color-success);
  opacity: 1;
}
.ai-terminal-ui-mode .ui-turn-copy-btn svg {
  width: 14px;
  height: 14px;
  display: block;
}

/* ─── Component Base ─── */
.ai-terminal-ui-mode .ui-comp {
  position: relative;
}

/* ─── Thinking Block ─── */
.ai-terminal-ui-mode .ui-comp-thinking {
  border-left: 2px solid var(--color-text-muted);
  padding-left: var(--space-sm);
  margin-left: 2px;
}

.ai-terminal-ui-mode .ui-comp-thinking-header {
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

.ai-terminal-ui-mode .ui-comp-thinking-header:hover {
  color: var(--color-text-secondary);
}

.ai-terminal-ui-mode .ui-comp-thinking-header svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  opacity: 0.6;
}

.ai-terminal-ui-mode .ui-comp-thinking-title {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  font-style: italic;
  letter-spacing: var(--tracking-wide);
}

.ai-terminal-ui-mode .ui-comp-thinking-toggle {
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  transition: transform 0.2s var(--ease-spring);
  opacity: 0.5;
}

.ai-terminal-ui-mode .ui-comp-thinking-header[data-open="true"] .ui-comp-thinking-toggle {
  transform: rotate(180deg);
}

.ai-terminal-ui-mode .ui-comp-thinking-body {
  margin-top: 6px;
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  background: linear-gradient(135deg,
    var(--color-accent-soft) 0%,
    var(--color-surface) 100%
  );
  border-left: 2px solid var(--color-border-accent);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--color-text-muted);
  white-space: pre-wrap;
  height: 78px;
  overflow: hidden;
  font-family: var(--font-mono);
  position: relative;
}
/* 思考内容末尾流式光标 */
.ai-terminal-ui-mode .ui-comp-thinking[data-active="true"] .ui-comp-thinking-body::after {
  content: "";
  display: inline-block;
  width: 6px; height: 13px;
  background: var(--color-accent);
  opacity: 0.7;
  margin-left: 2px;
  vertical-align: text-bottom;
  animation: blink 0.8s infinite;
}

/* ═══ 三段固定布局：工具链 → 状态词 → 思考内容 ═══ */
.ai-terminal-ui-mode .ui-turn-chain-slot {
  min-height: 22px;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 4px;
}
.ai-terminal-ui-mode .ui-turn-status-slot {
  height: 20px;
  line-height: 20px;
  margin-top: 6px;
  font-size: 11px;
  color: var(--color-text-faint);
  font-family: var(--font-mono);
  padding: 2px 0;
}
.ai-terminal-ui-mode .ui-turn-thinking-slot {
  margin-top: 6px;
  visibility: hidden;
  background: var(--color-surface);
  border-left: 3px solid var(--color-accent);
  border-radius: 4px;
  height: 106px;
  overflow: hidden;
  position: relative;
  cursor: ns-resize;
}
.ai-terminal-ui-mode .ui-turn-thinking-slot::before,
.ai-terminal-ui-mode .ui-turn-thinking-slot::after {
  content: ''; position: absolute; left: 0; right: 0; height: 1px;
  background: var(--color-border-strong); z-index: 2; pointer-events: none;
}
.ai-terminal-ui-mode .ui-turn-thinking-slot::before { top: 0; }
.ai-terminal-ui-mode .ui-turn-thinking-slot::after { bottom: 0; }
.ai-terminal-ui-mode .ui-turn-thinking-canvas {
  position: absolute;
  width: 100%;
  left: 0;
  padding: 15px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: flex-end;
  will-change: transform;
  font-size: 11px;
  line-height: 1.5;
  color: var(--color-text);
  font-family: var(--font-mono);
}
.ai-terminal-ui-mode .ui-turn-thinking-canvas .log-line { font-size: 11px; line-height: 1.5; color: var(--color-text); opacity: 0.8; }
.ai-terminal-ui-mode .ui-stream-status-spinner { display: inline-flex; align-items: center; margin-right: 4px; }
.ai-terminal-ui-mode .ui-stream-status-spinner svg { width: 12px; height: 12px; }
.ai-terminal-ui-mode .ui-stream-status-word { color: var(--color-text-muted); }
.ai-terminal-ui-mode .ui-stream-status-meta { color: var(--color-text-faint); margin-left: 4px; }

/* ── 工具链 ── */
.ai-terminal-ui-mode .ui-comp-tools.tool-chain {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 0;
}

/* ── 节点基础：每行最多 4 个 ── */
.ai-terminal-ui-mode .ui-tool-row.node {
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
  transform: translateY(5px);
  transition: all 0.3s ease;
}
.ai-terminal-ui-mode .ui-tool-row.node.visible { opacity: 1; transform: translateY(0); }
/* 节点文本截断 */
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-row-name { font-weight: 600; color: inherit; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-row-params { display: none; }
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-row-icon { width: 12px; height: 12px; flex-shrink: 0; }
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-status { margin-left: 2px; flex-shrink: 0; }

/* ═══ 动效 ═══ */

/* ── 连线：呼吸流光 + 数据流向粒子 ── */
.ai-terminal-ui-mode .tool-connector {
  width: 0; height: 2px;
  background: var(--color-accent-soft);
  margin: 0 4px;
  position: relative;
  transition: width 0.3s ease;
}
.ai-terminal-ui-mode .tool-connector.active {
  width: 22px;
  animation: line-breathe var(--breathe-dur, 4s) ease-in-out var(--breathe-del, 0s) infinite;
}
.ai-terminal-ui-mode .tool-connector.active::after {
  content: '';
  position: absolute;
  top: 50%; transform: translateY(-50%);
  width: 8px; height: 3px;
  border-radius: 2px;
  background: var(--color-accent);
  box-shadow:
    0 0 4px var(--color-accent),
    0 0 10px var(--color-accent-glow),
    -4px 0 6px var(--color-accent-soft);
  animation: flow-particle 0.7s ease-in-out infinite;
}
@keyframes flow-particle {
  0%   { left: -8px; opacity: 1; }
  100% { left: calc(100% + 8px); opacity: 0; }
}
@keyframes line-breathe {
  0%, 100% { opacity: 0.25; background: var(--color-accent-soft); }
  50%      { opacity: 1;    background: var(--color-accent-glow); }
}

/* ── 状态覆盖 ── */
.ai-terminal-ui-mode .ui-tool-row.node.success {
  color: var(--color-text);
  border-color: var(--color-success-soft);
}
.ai-terminal-ui-mode .ui-tool-row.node.success .ui-tool-row-icon svg { color: var(--color-success); }
.ai-terminal-ui-mode .ui-tool-row.node.error {
  color: var(--color-text);
  border-color: var(--color-error);
  animation: glitch-burst 0.12s ease-in-out 2;
}
.ai-terminal-ui-mode .ui-tool-row.node.error .ui-tool-row-icon svg { color: var(--color-error); }
.ai-terminal-ui-mode .ui-tool-row.node.processing {
  color: var(--color-accent);
  border-color: var(--color-accent);
}
.ai-terminal-ui-mode .ui-tool-row.node.processing::after {
  content: '';
  display: inline-block;
  width: 6px; height: 12px;
  background: var(--color-accent);
  margin-left: 6px;
  animation: blink 0.8s step-end infinite;
}

/* ── 已完成（不消失） ── */
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done {
  opacity: 0.6; background: transparent; border-color: transparent; padding: 2px 6px;
}
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done:hover { opacity: 0.9; background: var(--color-surface-hover); border-radius: 4px; }
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-row-params,
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-row-icon { display: none; }
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-row-name { font-weight: 500; font-size: 10px; color: var(--color-text-muted); }
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-status svg { width: 10px; height: 10px; }

/* ── 所有关键帧 ── */
@keyframes glitch-burst {
  0%, 100% { transform: translateX(0); }
  50% { transform: translateX(-3px); background: var(--color-error-soft); }
}
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
@keyframes fade-in { to { opacity: 1; } }

.ai-terminal-ui-mode .ui-status-done { color: var(--color-success); }
.ai-terminal-ui-mode .ui-status-error { color: var(--color-error); }
.ai-terminal-ui-mode .ui-tool-summary {
  padding: 2px 0 2px 30px;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

.ai-terminal-ui-mode .ui-tool-summary-name {
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
}

.ai-terminal-ui-mode .ui-tool-summary-meta {
  margin-left: var(--space-xs);
  opacity: 0.7;
}

/* Tool card (expanded detail view) */
.ai-terminal-ui-mode .tool-card {
  background: var(--color-surface-hover);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  padding: var(--space-sm);
}

.ai-terminal-ui-mode .tool-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.ai-terminal-ui-mode .tool-card-body {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  max-height: 200px;
  overflow: auto;
  margin-top: var(--space-xs);
}

.ai-terminal-ui-mode .tool-status-icon {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ai-terminal-ui-mode .tool-status-icon.running {
  color: var(--color-warning);
  animation: ui-pulse 1.5s ease-in-out infinite;
}

.ai-terminal-ui-mode .tool-status-icon.success {
  color: var(--color-success);
}

.ai-terminal-ui-mode .tool-status-icon.error {
  color: var(--color-error);
}

.ai-terminal-ui-mode .tool-status-icon.pending {
  color: var(--color-text-muted);
}

/* ─── Content (Markdown) ─── */
.ai-terminal-ui-mode .ui-comp-content {
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  color: var(--color-text);
  word-break: break-word;
}

.ai-terminal-ui-mode .md-para-gap {
  height: var(--space-xs);
}

.ai-terminal-ui-mode .ui-comp-content:empty { display: none; }

/* Markdown elements */
.ai-terminal-ui-mode .md-h1 {
  font-family: var(--font-heading);
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  margin: var(--space-md) 0 var(--space-sm);
  color: var(--color-text);
  letter-spacing: var(--tracking-tight);
  line-height: var(--leading-tight);
}

.ai-terminal-ui-mode .md-h2 {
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

.ai-terminal-ui-mode .md-h3 {
  font-family: var(--font-heading);
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  margin: var(--space-sm) 0 var(--space-xs);
  color: var(--color-text);
  line-height: var(--leading-tight);
}

.ai-terminal-ui-mode .md-h4 {
  font-family: var(--font-heading);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  margin: var(--space-sm) 0 var(--space-xs);
  color: var(--color-text);
  line-height: var(--leading-tight);
}

.ai-terminal-ui-mode .md-code-block {
  margin: var(--space-sm) 0;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
}

.ai-terminal-ui-mode .md-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-sm) var(--space-md);
  background: var(--color-surface-hover);
  border-bottom: 1px solid var(--color-border);
}

.ai-terminal-ui-mode .md-code-lang {
  font-size: var(--text-xs);
  text-transform: uppercase;
  color: var(--color-text-muted);
  letter-spacing: var(--tracking-widest);
  font-family: var(--font-mono);
  font-weight: var(--weight-medium);
}

.ai-terminal-ui-mode .md-code-copy {
  padding: 2px var(--space-sm);
  font-size: var(--text-xs);
  border-radius: var(--radius-sm);
  background: transparent;
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}

.ai-terminal-ui-mode .md-code-copy:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.ai-terminal-ui-mode .md-code-block pre {
  margin: 0;
  padding: var(--space-md);
  overflow-x: auto;
  font-size: var(--text-xs);
  line-height: var(--leading-relaxed);
}

.ai-terminal-ui-mode .md-code-block code {
  font-family: var(--font-mono);
  background: transparent;
}

.ai-terminal-ui-mode .md-inline-code {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background: var(--color-surface-hover);
  padding: 2px var(--space-sm);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
}

.ai-terminal-ui-mode .md-blockquote {
  margin: var(--space-sm) 0;
  padding: var(--space-sm) var(--space-md);
  border-left: 3px solid var(--color-accent);
  background: var(--color-surface-hover);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  color: var(--color-text-muted);
  font-style: italic;
}

.ai-terminal-ui-mode .md-list-item {
  padding-left: var(--space-lg);
  position: relative;
  margin: 2px 0;
}

.ai-terminal-ui-mode .md-list-bullet {
  position: absolute;
  left: 2px;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  top: 2px;
}

.ai-terminal-ui-mode .md-list-num {
  position: absolute;
  left: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-family: var(--font-mono);
}

.ai-terminal-ui-mode .md-hr {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: var(--space-md) 0;
}

.ai-terminal-ui-mode .md-table {
  width: 100%;
  border-collapse: collapse;
  margin: var(--space-md) 0;
  font-size: var(--text-xs);
}

.ai-terminal-ui-mode .md-table th,
.ai-terminal-ui-mode .md-table td {
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--color-border);
  text-align: left;
}

.ai-terminal-ui-mode .md-table th {
  background: var(--color-surface-hover);
  font-weight: var(--weight-semibold);
  font-size: var(--text-xs);
}

.ai-terminal-ui-mode .md-table tr:nth-child(even) {
  background: var(--color-surface);
}

.ai-terminal-ui-mode .md-link {
  color: var(--color-accent);
  text-decoration: none;
  border-bottom: 1px solid var(--color-border-accent);
  transition: border-color 0.15s ease;
}

.ai-terminal-ui-mode .md-link:hover {
  border-bottom-color: var(--color-accent);
}

.ai-terminal-ui-mode .md-task-box {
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

.ai-terminal-ui-mode .md-task-checked {
  background: var(--color-accent);
  border-color: var(--color-accent);
}

.ai-terminal-ui-mode .md-task-checked::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 1px;
  width: 4px;
  height: 8px;
  border: solid var(--color-text-on-accent);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}

/* ─── Waiting Indicator ─── */
.ai-terminal-ui-mode .ui-waiting {
  display: flex;
  gap: var(--space-xs);
  padding: var(--space-md) var(--space-xs);
  align-items: center;
}

.ai-terminal-ui-mode .ui-waiting-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-text-muted);
  animation: ui-pulse 1.4s infinite ease-in-out;
}

.ai-terminal-ui-mode .ui-waiting-dot:nth-child(2) { animation-delay: 0.2s; }
.ai-terminal-ui-mode .ui-waiting-dot:nth-child(3) { animation-delay: 0.4s; }

/* ─── System Message ─── */
.ai-terminal-ui-mode .ui-system-msg {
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
.ai-terminal-ui-mode .input-zone {
  position: relative;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  flex-shrink: 0;
}

.ai-terminal-ui-mode .input-toolbar {
  display: flex;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-md);
}

.ai-terminal-ui-mode .tool-btn {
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

.ai-terminal-ui-mode .tool-btn:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.ai-terminal-ui-mode .tool-btn.active {
  background: var(--color-accent-soft);
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* Capability popup */
.ai-terminal-ui-mode .cap-popup {
  display: none;
  position: absolute;
  bottom: 100%;
  left: var(--space-md);
  width: var(--cap-popup-width);
  max-height: var(--cap-popup-max-height);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  z-index: 100;
}

.ai-terminal-ui-mode .cap-popup.show {
  display: flex;
  flex-direction: column;
  animation: slide-up 0.2s var(--ease-spring);
}

/* Slash / At menu */
.ai-terminal-ui-mode .input-menu {
  display: none;
  position: absolute;
  bottom: 100%;
  left: var(--space-md);
  width: var(--menu-width);
  max-height: var(--menu-max-height);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  z-index: 100;
}

.ai-terminal-ui-mode .input-menu.show {
  display: flex;
  flex-direction: column;
}

.ai-terminal-ui-mode .menu-item {
  padding: var(--space-sm) var(--space-md);
  cursor: pointer;
  transition: background 0.1s ease;
}

.ai-terminal-ui-mode .menu-item:hover {
  background: var(--color-surface-hover);
}

.ai-terminal-ui-mode .menu-item.highlighted {
  background: var(--color-accent-soft);
}

.ai-terminal-ui-mode .menu-item-label {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-accent);
}

.ai-terminal-ui-mode .menu-item-desc {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  margin-top: 2px;
}

/* Mention chips */
.ai-terminal-ui-mode .input-mentions {
  display: flex;
  flex-wrap: nowrap; overflow-x: auto;
  gap: 4px;
  padding: 0 var(--space-md);
}

.ai-terminal-ui-mode .mention-chip {
  display: inline-flex;
  align-items: center;
  background: var(--color-accent-soft);
  border: 1px solid var(--color-border-accent);
  border-radius: var(--radius-sm);
  padding: 1px 6px;
  font-size: var(--text-xs);
  color: var(--color-accent);
}

.ai-terminal-ui-mode .mention-chip-remove {
  cursor: pointer;
  margin-left: 4px;
  opacity: 0.7;
  transition: opacity 0.15s ease;
}

.ai-terminal-ui-mode .mention-chip-remove:hover {
  opacity: 1;
}

/* Input bar */
.ai-terminal-ui-mode .input-bar {
  display: flex;
  align-items: flex-end;
  padding: var(--space-sm) var(--space-md);
  gap: var(--space-sm);
}

.ai-terminal-ui-mode .input-field {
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

.ai-terminal-ui-mode .input-field::placeholder {
  color: var(--color-text-muted);
}

.ai-terminal-ui-mode .input-field:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent-soft);
}

.ai-terminal-ui-mode .send-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--color-accent);
  color: var(--color-text-on-accent);
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.ai-terminal-ui-mode .send-btn:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

.ai-terminal-ui-mode .send-btn:active {
  transform: scale(0.95);
}

.ai-terminal-ui-mode .send-btn.disabled {
  opacity: 0.4;
  cursor: not-allowed;
  pointer-events: none;
}

.ai-terminal-ui-mode .send-btn.stop {
  background: var(--color-error);
  animation: ui-pulse 1.4s infinite ease-in-out;
}

.ai-terminal-ui-mode .send-btn.stop:hover:not(:disabled) {
  opacity: 0.9;
  transform: translateY(-1px);
}


/* ─── Status indicator (shared) ─── */
.ai-terminal-ui-mode .ui-status-connected {
  background: var(--color-success-soft);
  color: var(--color-success);
}

/* ─── Messages Container (legacy compat) ─── */
.ai-terminal-ui-mode .ui-mode-messages {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  user-select: text;
  -webkit-user-select: text;
}

/* ─── Approval Card ─── */
.ai-terminal-ui-mode .ui-approval-card {
  margin: var(--space-sm) 0;
  padding: var(--space-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-warning-soft);
  background: rgba(245, 158, 11, 0.04);
}

.ai-terminal-ui-mode .ui-approval-header {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-warning);
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.ai-terminal-ui-mode .ui-approval-header svg {
  width: 14px;
  height: 14px;
}

.ai-terminal-ui-mode .ui-approval-params {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  margin-bottom: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  background: var(--color-surface);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  border: 1px solid var(--color-border);
}

.ai-terminal-ui-mode .ui-approval-detail-toggle {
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

.ai-terminal-ui-mode .ui-approval-detail-toggle:hover {
  background: var(--color-surface-hover);
}

.ai-terminal-ui-mode .ui-approval-detail {
  font-size: var(--text-xs);
  padding: var(--space-sm);
  background: var(--color-surface);
  border-radius: var(--radius-sm);
  overflow-x: auto;
  margin-bottom: var(--space-sm);
  border: 1px solid var(--color-border);
}

.ai-terminal-ui-mode .ui-approval-detail pre {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  white-space: pre-wrap;
  word-break: break-all;
}

.ai-terminal-ui-mode .ui-approval-actions {
  display: flex;
  gap: var(--space-sm);
  align-items: center;
  flex-wrap: nowrap; overflow-x: auto;
}

.ai-terminal-ui-mode .ui-approval-btn {
  padding: var(--space-xs) var(--space-md);
  font-size: var(--text-xs);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  cursor: pointer;
  font-weight: var(--weight-medium);
  transition: all 0.15s ease;
}

.ai-terminal-ui-mode .ui-approval-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.ai-terminal-ui-mode .ui-approval-approve {
  background: var(--color-success-soft);
  color: var(--color-success);
  border-color: rgba(34, 197, 94, 0.25);
}

.ai-terminal-ui-mode .ui-approval-approve:hover:not(:disabled) {
  background: rgba(34, 197, 94, 0.18);
  transform: translateY(-1px);
}

.ai-terminal-ui-mode .ui-approval-reject {
  background: var(--color-error-soft);
  color: var(--color-error);
  border-color: rgba(239, 68, 68, 0.25);
}

.ai-terminal-ui-mode .ui-approval-reject:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.18);
  transform: translateY(-1px);
}

.ai-terminal-ui-mode .ui-approval-supplement {
  background: var(--color-surface-hover);
  color: var(--color-text);
  border-color: var(--color-border);
}

.ai-terminal-ui-mode .ui-approval-supplement:hover:not(:disabled) {
  background: var(--color-surface);
  transform: translateY(-1px);
}

.ai-terminal-ui-mode .ui-approval-status {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  margin-top: var(--space-xs);
  font-style: italic;
}

.ai-terminal-ui-mode .ui-approval-approved {
  border-color: rgba(34, 197, 94, 0.2);
  background: rgba(34, 197, 94, 0.02);
}

.ai-terminal-ui-mode .ui-approval-rejected {
  border-color: rgba(239, 68, 68, 0.2);
  background: rgba(239, 68, 68, 0.02);
}

.ai-terminal-ui-mode .ui-approval-reexecuting {
  padding: var(--space-sm) var(--space-md);
  font-size: var(--text-xs);
  color: var(--color-accent);
  font-style: italic;
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.ai-terminal-ui-mode .ui-supplement-wrapper {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  width: 100%;
}

.ai-terminal-ui-mode .ui-supplement-input {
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

.ai-terminal-ui-mode .ui-supplement-input:focus {
  border-color: var(--color-accent);
}

.ai-terminal-ui-mode .ui-supplement-btn-row {
  display: flex;
  gap: var(--space-sm);
}

/* ─── Workflows Panel ─── */
.ai-terminal-ui-mode .ui-workflows-popup {
  width: var(--cap-popup-width);
  max-height: var(--cap-popup-max-height);
  overflow: hidden;
  padding: var(--space-sm);
  flex-direction: column;
  gap: var(--space-xs);
}

.ai-terminal-ui-mode .ui-workflows-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-md);
}

.ai-terminal-ui-mode .ui-workflow-item {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  cursor: pointer;
  transition: transform 0.15s var(--ease-spring),
              border-color 0.15s ease,
              box-shadow 0.15s ease;
}

.ai-terminal-ui-mode .ui-workflow-item:hover {
  transform: translateY(-1px);
  border-color: var(--color-accent);
  box-shadow: var(--shadow-md);
}

.ai-terminal-ui-mode .ui-workflow-name {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-text);
  margin-bottom: 2px;
}

.ai-terminal-ui-mode .ui-workflow-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.ai-terminal-ui-mode .ui-workflow-desc {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-terminal-ui-mode .ui-workflow-steps {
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
.ai-terminal-ui-mode .ui-stream-status {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 2px;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  animation: slide-up 0.2s ease;
}

.ai-terminal-ui-mode .ui-stream-status-word {
  font-style: italic;
  color: var(--color-text-secondary);
}

.ai-terminal-ui-mode .ui-stream-status-meta {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  opacity: 0.75;
}

/* ─── Status Bar (scoped to avoid conflict with Obsidian's .status-bar) ─── */
.ai-terminal-ui-mode .status-bar {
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
