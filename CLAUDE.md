# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Obsidian plugin that embeds a full terminal (xterm.js + node-pty) for running AI CLI tools (Claude Code, Codex, OpenCode, etc.) directly inside Obsidian. Includes a streaming text animation system for AI-generated file edits and a secondary "UI Mode" chat view powered by the `@anthropic-ai/claude-agent-sdk`.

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
- **TerminalView** (`src/terminal/terminal-view.ts`) — multi-tab xterm.js terminal with workspace picker, drag-drop, copy/paste
- **UIModeView** (`src/ui-mode/UIModeView.ts`) — chat-bubble interface powered by the Claude Agent SDK with real-time streaming

### PTY Bridge Pattern

node-pty is a native module that cannot load in Electron's renderer worker_threads. The workaround is a separate child process:

```
TerminalView
  → TerminalSession (src/terminal-session.ts) — manages child_process
    → pty-bridge.js (src/pty-bridge.js) — standalone Node.js script, loads node-pty
      → Shell (powershell on Windows, bash/zsh on Unix)
```

Communication is line-delimited JSON over stdin/stdout. Protocol messages: `spawn`, `write`, `resize`, `kill` (inbound); `ready`, `data`, `exit`, `error` (outbound).

UI Mode does NOT use the PTY bridge — it communicates directly with the Claude Agent SDK via `ClaudeSDKProvider` (`src/ui-mode/ClaudeSDKProvider.ts`).

### Session Registry

`SessionRegistry` (`src/core/session-registry.ts`) is a singleton that manages all terminal and UI sessions across view lifecycle. It supports detach/reattach so sessions survive view recreation, with a max of 10 sessions per type and automatic eviction of oldest detached sessions.

### Claude Agent SDK Integration

`ClaudeSDKProvider` wraps `@anthropic-ai/claude-agent-sdk`:
- Uses an `AsyncGenerator` as the `prompt` parameter to `query()`, enabling a never-ending multi-turn session that survives individual response completions
- `canUseTool` callback returns a Promise resolved by user Approve/Reject in the UI
- `findNativeBinary()` resolves the platform-specific `claude` binary from installed SDK packages
- `buildEnv()` injects model config (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_MODEL`) from `~/.claude/models/*.json`
- Supports `setEnabledSkills()` and `setSystemRules()` for runtime configuration changes

### UI Mode Architecture

`UIModeView` (2270+ lines) is organized into:

**Layout** (top to bottom): TopBar (agent badge, mode switcher, action buttons) → TabBar → ContextSection (note-type-aware quick actions) → Surface (message containers per tab) → InputZone (textarea + capability toolbar)

**Three-tier turn structure**: Each AI turn renders `chainEl` (tool call chain), `statusEl` (spinner + word + timer), and `thinkingBodyEl` (thinking content with lerp scrolling). Tool calls render as compact horizontal nodes with connector lines.

**Subsystems**:
- `input/` — InputManager (textarea + send/abort), SlashCommandMenu, AtFileMenu
- `models/` — ModelManager (`~/.claude/models/*.json` CRUD), ModelPanel (switcher UI)
- `capabilities/` — SkillsPanel, WorkflowsPanel, MemoryPanel
- `context/` — NoteTypeDetector (draft/code/graph/empty), QuickActions
- `theme/` — CSS custom properties ("Eastern Minimal" design tokens)
- `ui-components.ts` — DOM rendering for messages/turns/tools
- `ui-markdown.ts` — Custom Markdown-to-HTML renderer (no external library)
- `ui-styles.ts` — Runtime-injected theme CSS

### Streaming Animations

`src/streaming/streaming-extension.ts` is a CodeMirror 6 `ViewPlugin` registered globally via `this.registerEditorExtension()`. Animates file edits with styles based on change size: Ink (<100 chars, blur-to-clear), Trace (100-800 chars, purple flash), Flip (>800 chars, 3D rotation). New files use Sweep animation. Uses LCS diff for small texts, prefix/suffix diff for large texts (`src/streaming/diff-utils.ts`).

## Build Pipeline

esbuild (`esbuild.config.mjs`) bundles `src/main.ts` → `dist/main.js` (CJS, ES2018, node platform). Post-build steps:
1. Copy `src/pty-bridge.js` to `dist/` (unbundled, runs standalone)
2. Concatenate `@xterm/xterm` CSS + `styles.css` + `src/ui-mode/styles.css` → `dist/styles-out.css`
3. Patch `import.meta.url` references transpiled to CJS with `pathToFileURL(__filename)` fallback

Externals: `obsidian`, `electron`, `node-pty`, all `node:*` builtins, all `@codemirror/*` packages. Bundled: `@xterm/xterm`, `@anthropic-ai/claude-agent-sdk`.

## Plugin Settings

- `defaultMode`: `'terminal' | 'ui'` — which view the ribbon icon opens
- `preferredTool`: string — display name for UI mode parser selection (legacy)
- `permissionMode`: `'manual' | 'auto'` — auto-approve tool calls
- `terminalCwd` / `uiCwd`: default working directories
- `activeModelName`: selected model from `~/.claude/models/`
- `enabledSkills`: list of enabled skill IDs
- `systemRules`: custom system prompt rules

Settings are managed via a full settings tab with General, System Rules, Model Management, and Skill Management sections (`src/settings.ts`).
