export const MESSAGES_CSS = `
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

/* copy button */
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
/* streaming cursor */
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

/* ═══ Three-slot layout ═══ */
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
  box-shadow:
    inset 0 10px 14px -8px rgba(0,0,0,0.45),
    inset 0 -10px 14px -8px rgba(0,0,0,0.45);
}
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
.ai-terminal-ui-mode .ui-stream-status-spinner {
  display: inline;
  margin-right: 4px;
  vertical-align: middle;
  position: relative;
  top: -1px;
}
.ai-terminal-ui-mode .ui-stream-status-word { color: var(--color-text-muted); }
.ai-terminal-ui-mode .ui-stream-status-meta { color: var(--color-text-faint); margin-left: 4px; }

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

/* ─── Compaction Divider ─── */
.ai-terminal-ui-mode .ui-compaction-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 0;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  opacity: 0.6;
}
.ai-terminal-ui-mode .ui-compaction-divider::before,
.ai-terminal-ui-mode .ui-compaction-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--color-border);
}
.ai-terminal-ui-mode .ui-compaction-divider-text {
  white-space: nowrap;
  flex-shrink: 0;
}

/* ─── Snapshot Area ─── */
.ai-terminal-ui-mode .ui-snapshot {
  opacity: 0.82;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}
`;
