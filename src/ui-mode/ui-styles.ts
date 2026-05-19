// ui-styles.ts — UI Mode style injection
// Eastern Minimal design system: styles split by component into styles/*.ts modules.

import { loadThemeTokens } from "./theme/tokens";
import { KEYFRAMES_CSS } from "./styles/keyframes";
import { LAYOUT_CSS } from "./styles/layout";
import { CONTEXT_CSS } from "./styles/context";
import { CHAT_AREA_CSS } from "./styles/chat-area";
import { MESSAGES_CSS } from "./styles/messages";
import { TOOLS_CSS } from "./styles/tools";
import { INPUT_CSS } from "./styles/input";
import { APPROVAL_CSS } from "./styles/approval";
import { WORKFLOWS_CSS } from "./styles/workflows";
import { STREAMING_CSS } from "./styles/streaming";
import { SCROLLBAR_CSS } from "./styles/scrollbar";

const CSS_CONTENT =
  KEYFRAMES_CSS +
  LAYOUT_CSS +
  CONTEXT_CSS +
  CHAT_AREA_CSS +
  MESSAGES_CSS +
  TOOLS_CSS +
  INPUT_CSS +
  APPROVAL_CSS +
  WORKFLOWS_CSS +
  STREAMING_CSS +
  SCROLLBAR_CSS;

/** Inject all UI mode styles into the document (idempotent). */
export function loadStyles(doc: Document): void {
  loadThemeTokens(doc);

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
