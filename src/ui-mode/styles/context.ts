export const CONTEXT_CSS = `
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
`;
