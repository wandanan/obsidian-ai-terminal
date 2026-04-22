import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import type { TerminalSession } from "./terminal-session";

export const XTERM_THEME = {
  background: "#1e1e1e",
  foreground: "#d4d4d4",
  cursor: "#d4d4d4",
  selectionBackground: "#264f78",
  black: "#000000",
  red: "#cd3131",
  green: "#0dbc79",
  yellow: "#e5e510",
  blue: "#2472c8",
  magenta: "#bc3fbc",
  cyan: "#11a8cd",
  white: "#e5e5e5",
  brightBlack: "#666666",
  brightRed: "#f14c4c",
  brightGreen: "#23d18b",
  brightYellow: "#f5f543",
  brightBlue: "#3b8eea",
  brightMagenta: "#d670d6",
  brightCyan: "#29b8db",
  brightWhite: "#ffffff",
};

export interface TerminalInstance {
  xterm: Terminal;
  fitAddon: FitAddon;
  cols: number;
  rows: number;
}

export function createTerminalInstance(containerEl: HTMLElement): TerminalInstance {
  const xterm = new Terminal({
    cursorBlink: true,
    fontFamily: "Consolas, 'Courier New', monospace",
    fontSize: 13,
    scrollback: 5000,
    theme: XTERM_THEME,
  });

  const fitAddon = new FitAddon();
  xterm.loadAddon(fitAddon);
  xterm.open(containerEl);

  const dims = fitAddon.proposeDimensions();
  const cols = dims?.cols ?? 80;
  const rows = dims?.rows ?? 24;

  return { xterm, fitAddon, cols, rows };
}

export function fitAndResize(fitAddon: FitAddon, session: TerminalSession): void {
  fitAddon.fit();
  const d = fitAddon.proposeDimensions();
  if (d) {
    session.resize(d.cols, d.rows);
  }
}
