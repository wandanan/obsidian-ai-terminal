// ui-styles.ts — UI Mode 样式注入

export function loadStyles(doc: Document): void {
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
.ui-mode-header-cwd {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-muted);
  background: var(--background-modifier-form-field);
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid var(--background-modifier-border);
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  user-select: text;
  -webkit-user-select: text;
}
.ui-mode-messages * {
  user-select: text;
  -webkit-user-select: text;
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
  user-select: none !important;
  -webkit-user-select: none !important;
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
  line-height: 1.5;
  color: var(--text-normal);
  word-break: break-word;
}
.md-para-gap {
  height: 4px;
}
.ui-comp-content:empty { display: none; }

/* Markdown */
.md-h1 {
  font-size: 20px;
  font-weight: 700;
  margin: 12px 0 6px;
  color: var(--text-normal);
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.md-h2 {
  font-size: 17px;
  font-weight: 600;
  margin: 10px 0 5px;
  color: var(--text-normal);
  letter-spacing: -0.01em;
  line-height: 1.25;
  border-bottom: 1px solid var(--background-modifier-border);
  padding-bottom: 4px;
}
.md-h3 {
  font-size: 15px;
  font-weight: 600;
  margin: 8px 0 3px;
  color: var(--text-normal);
  line-height: 1.3;
}
.md-code-block {
  margin: 8px 0;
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
  margin: 6px 0;
  padding: 6px 12px;
  border-left: 3px solid var(--interactive-accent);
  background: var(--background-secondary-alt);
  border-radius: 0 6px 6px 0;
  color: var(--text-muted);
  font-style: italic;
}
.md-list-item {
  padding-left: 18px;
  position: relative;
  margin: 2px 0;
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
  margin: 10px 0;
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
.ui-mode-send-btn.stop {
  background: var(--text-error, #e74c3c);
  animation: uiPulse 1.4s infinite ease-in-out;
}
.ui-mode-send-btn.stop:hover:not(:disabled) {
  opacity: 0.9;
  transform: translateY(-1px);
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

/* ═══ Streaming Status Bar ═══ */
.ui-stream-status {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 0 2px;
  font-size: 11px;
  color: var(--text-faint);
  animation: uiFadeIn 0.2s ease;
}
.ui-stream-status-spinner {
  display: flex;
  align-items: center;
  animation: uiSpin 2s linear infinite;
  opacity: 0.5;
}
.ui-stream-status-spinner svg {
  width: 12px;
  height: 12px;
  display: block;
}
.ui-stream-status-word {
  font-style: italic;
  color: var(--text-muted);
}
.ui-stream-status-meta {
  font-family: var(--font-monospace);
  font-size: 10.5px;
  opacity: 0.75;
}
`;
