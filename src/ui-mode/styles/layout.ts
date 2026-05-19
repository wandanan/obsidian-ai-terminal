export const LAYOUT_CSS = `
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
`;
