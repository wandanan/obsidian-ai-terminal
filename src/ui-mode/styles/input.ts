export const INPUT_CSS = `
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
`;
