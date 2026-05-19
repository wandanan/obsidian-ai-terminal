export const APPROVAL_CSS = `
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
`;
