export const TOOLS_CSS = `
/* ── Tool chain ── */
.ai-terminal-ui-mode .ui-comp-tools.tool-chain {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 0;
}

/* ── Node base ── */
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
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-row-name { font-weight: 600; color: inherit; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-row-params { display: none; }
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-row-icon { width: 12px; height: 12px; flex-shrink: 0; }
.ai-terminal-ui-mode .ui-tool-row.node .ui-tool-status { margin-left: 2px; flex-shrink: 0; }

/* ── Connector ── */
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

/* ── State overrides ── */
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

/* ── Done --------------------------------------------------- */
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done {
  opacity: 0.6; background: transparent; border-color: transparent; padding: 2px 6px;
}
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done:hover { opacity: 0.9; background: var(--color-surface-hover); border-radius: 4px; }
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-row-params,
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-row-icon { display: none; }
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-row-name { font-weight: 500; font-size: 10px; color: var(--color-text-muted); }
.ai-terminal-ui-mode .ui-tool-row.ui-tool-row-done .ui-tool-status svg { width: 10px; height: 10px; }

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
`;
