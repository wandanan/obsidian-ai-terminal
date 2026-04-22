import type { Terminal } from "@xterm/xterm";
import type { TerminalSession } from "./terminal-session";

export interface ClipboardHandlers {
  dispose(): void;
}

export function attachClipboardHandlers(
  xterm: Terminal,
  session: TerminalSession,
  containerEl: HTMLElement
): ClipboardHandlers {
  let pasteLock = false;

  // Ctrl+C copy with selection → clipboard; Ctrl+V paste from clipboard
  xterm.attachCustomKeyEventHandler((event: KeyboardEvent) => {
    if (event.type === "keydown") {
      // Ctrl+C copy
      if (event.ctrlKey && event.key === "c" && !event.shiftKey && xterm.hasSelection()) {
        navigator.clipboard.writeText(xterm.getSelection());
        return false;
      }
      // Ctrl+V paste — read clipboard ourselves, write once
      if (event.ctrlKey && event.key === "v" && !event.shiftKey) {
        if (pasteLock) return false;
        pasteLock = true;
        navigator.clipboard.readText().then((text) => {
          if (text) session.write(text);
          setTimeout(() => { pasteLock = false; }, 300);
        }).catch(() => { pasteLock = false; });
        return false;
      }
    }
    return true;
  });

  // Block xterm's native paste event to prevent double paste
  const pasteHandler = (e: ClipboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (pasteLock) return;
    pasteLock = true;
    const text = e.clipboardData?.getData("text");
    if (text) session.write(text);
    setTimeout(() => { pasteLock = false; }, 300);
  };
  xterm.element?.addEventListener("paste", pasteHandler, true);

  // Right-click paste from clipboard
  const contextMenuHandler = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    xterm.focus();
    navigator.clipboard.readText().then((text) => {
      if (text) {
        session.write(text);
      }
    }).catch((err) => {
      console.error("[terminal-view] clipboard read failed:", err);
    });
  };
  containerEl.addEventListener("contextmenu", contextMenuHandler);

  return {
    dispose() {
      xterm.element?.removeEventListener("paste", pasteHandler, true);
      containerEl.removeEventListener("contextmenu", contextMenuHandler);
    }
  };
}
