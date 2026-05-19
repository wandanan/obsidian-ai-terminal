export const SCROLLBAR_CSS = `
/* Scrollbar (thin, Eastern Minimal style) */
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
