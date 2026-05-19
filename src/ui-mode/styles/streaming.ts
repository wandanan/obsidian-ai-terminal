export const STREAMING_CSS = `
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

/* ─── Status Bar (scoped) ─── */
.ai-terminal-ui-mode .status-bar {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}
`;
