# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Obsidian plugin that embeds a full terminal (xterm.js + node-pty) for running AI CLI tools (Claude Code, Codex, OpenCode, etc.) directly inside Obsidian. Includes a streaming text animation system for AI-generated file edits and a secondary "UI Mode" chat view that parses terminal output into a chat interface.

## Build Commands

```bash
npm run dev      # Development build (sourcemaps, no minification)
npm run build    # Production build
npm run check    # TypeScript type-check only (tsc --noEmit)
npm run stage    # Build + copy artifacts + node-pty into stage/ and sync to Obsidian vault
```

No test framework or linter is configured.

## Architecture

### Dual View System

Two Obsidian `ItemView` types share the same leaf position, switching via `leaf.setViewState()`:
- **TerminalView** (`src/terminal-view.ts`) — multi-tab xterm.js terminal with workspace picker, drag-drop, copy/paste
- **UIModeView** (`src/ui-mode/UIModeView.ts`) — chat-bubble interface wrapping the same PTY, using `StreamParser` to convert raw terminal output into structured messages

### PTY Bridge Pattern

node-pty is a native module that cannot load in Electron's renderer worker_threads. The workaround is a separate child process:

```
TerminalView / UIModeView
  → TerminalSession (src/terminal-session.ts) — manages child_process
    → pty-bridge.js (src/pty-bridge.js) — standalone Node.js script, loads node-pty
      → Shell (powershell on Windows, bash/zsh on Unix)
```

Communication is line-delimited JSON over stdin/stdout. Protocol messages: `spawn`, `write`, `resize`, `kill` (inbound); `ready`, `data`, `exit`, `error` (outbound).

### Streaming Animations

`src/streaming-extension.ts` is a CodeMirror 6 `ViewPlugin` that animates external file edits (AI-generated content) with 4 styles based on edit size: Sweep (new files), Ink (<100 chars), Trace (100-800 chars), Flip (>800 chars). Uses LCS diff for small texts, prefix/suffix diff for large texts.

### StreamParser Heuristics

`src/ui-mode/StreamParser.ts` is a regex-based state machine (idle → user-input → ai-response) with parser presets per tool (`claude`, `codex`, `generic`). It detects prompts, AI signals, code fences, thinking blocks — no SDK integration, purely heuristic.

## Build Pipeline

esbuild (`esbuild.config.mjs`) bundles `src/main.ts` → `main.js` (CJS, node platform). Post-build steps:
1. Copy `src/pty-bridge.js` to output root (unbundled, runs standalone)
2. Concatenate `@xterm/xterm` CSS + `styles.css` → `styles-out.css`

Externals: `obsidian`, `electron`, `node-pty`, all `node:*` builtins, all `@codemirror/*` packages (provided by Obsidian/Electron at runtime).

## Plugin Settings

- `defaultMode`: `'terminal' | 'ui'` — which view the ribbon icon opens
- `preferredTool`: string — display name for UI mode parser selection
