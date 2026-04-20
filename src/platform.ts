import { Platform } from "obsidian";
import type { TerminalSpawnConfig } from "./types";

function pickWindowsShell(): { shellPath: string; shellArgs: string[] } {
  return {
    shellPath: "powershell.exe",
    shellArgs: ["-NoLogo"]
  };
}

function pickUnixShell(): { shellPath: string; shellArgs: string[] } {
  return {
    shellPath: process.env.SHELL || "/bin/bash",
    shellArgs: []
  };
}

export function buildSpawnConfig(cwd: string): TerminalSpawnConfig {
  const shell = Platform.isWin ? pickWindowsShell() : pickUnixShell();
  return {
    shellPath: shell.shellPath,
    shellArgs: shell.shellArgs,
    cwd,
    env: {
      ...process.env,
      TERM: "xterm-256color"
    }
  };
}

export function assertDesktopOnly(): void {
  if (!Platform.isDesktopApp) {
    throw new Error("Embedded terminal rehearsal only supports desktop Obsidian.");
  }
}
