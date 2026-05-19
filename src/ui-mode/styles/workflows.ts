export const WORKFLOWS_CSS = `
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
`;
