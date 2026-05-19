export const CHAT_AREA_CSS = `
/* ─── Chat Area ─── */
.ai-terminal-ui-mode .chat-area {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  user-select: text;
  -webkit-user-select: text;
}

.ai-terminal-ui-mode .chat-area * {
  user-select: text;
  -webkit-user-select: text;
}

/* ─── Message Bubble (generic) ─── */
.ai-terminal-ui-mode .msg-bubble {
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-sm);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
  color: var(--color-text);
  word-break: break-word;
}
`;
