# Obsidian AI Terminal

> [中文](./README.md) | **English**

Seamlessly embed a terminal in Obsidian, allowing you to use mainstream AI CLI programming tools like **Claude Code, Codex, OpenCode, Kimi Code, Qoder** directly in your familiar note-taking environment. Achieve the perfect fusion of AI programming and knowledge management.

![Demo](resources/demo_video.gif)

## Core Features

### 🖥️ Embedded Terminal - Zero Migration Cost
- **Fully Compatible**: Terminal supports any command-line tool, no special configuration needed
- **Ready to Use**: Run your familiar AI CLI apps directly (Claude Code / Codex / OpenCode / Kimi Code / Qoder, etc.)
- **Authentic Experience**: 100% restored terminal experience, shortcuts and interaction habits remain unchanged
- **Multi-tab & Multi-window**: Unlimited terminal tabs and windows, run multiple AI sessions simultaneously in the same repository. Works seamlessly with [cc_start](https://github.com/wandanan/cc_start.git) (supports using different models in different terminals at the same time)

### ✨ AI Streaming Text Animation Effects
When AI generates or modifies note content, the plugin automatically plays elegant fade-in animations, allowing you to perceive content changes in real-time:

| Effect | Scenario | Description |
|--------|----------|-------------|
| **Sweep** | New file | Smooth fade-in, creating a sense of continuation |
| **Ink** | Small changes (<100 chars) | Ink diffusion, polishing feel |
| **Trace** | Medium changes (100-800 chars) | Guided tracking, modification feel |
| **Flip** | Large changes (>800 chars) | Elegant flip, replacement feel |

### 📝 Seamless AI + Note Creation Experience
- **Chat While Taking Notes**: AI dialogue and note editing in the same window, context never lost
- **Real-time Perception**: When files are modified by AI, changes are highlighted with animations
- **Content Accumulation**: AI-generated content directly falls into Obsidian knowledge base, automatically forming structured documents
- **Bidirectional Linkage**: Terminal file operations ↔ Note viewing/editing, seamless switching

## Supported AI CLI Tools

This plugin's terminal is fully compatible with the following AI programming assistants (and any command-line tools):

| Tool | Website | Description |
|------|---------|-------------|
| **Claude Code** | https://claude.ai/code | Anthropic official CLI |
| **Codex** | https://github.com/openai/codex | OpenAI official coding tool |
| **OpenCode** | https://github.com/opencode-ai/opencode | Open source AI programming assistant |
| **Kimi Code** | https://www.moonshot.cn/ | Moonshot AI Kimi CLI |
| **Qoder** | https://github.com/invoker/qoder | Lightweight AI code assistant |
| **Aider** | https://aider.chat/ | Multi-model pair programming tool |
| **Continue** | https://continue.dev/ | Open source AI code assistant |

**No Configuration Required**: Simply type commands like `claude`, `codex`, `kimi` in the terminal to use, exactly like your usual terminal operations.

## Installation

### Method 1: Manual Installation

1. Download the plugin release package and extract it
2. Copy the extracted folder to the Obsidian plugins directory:
   ```
   <YourVault>/.obsidian/plugins/obsidian-ai-terminal/
   ```
3. Enable **AI Terminal** in Obsidian Settings → Community Plugins

### Method 2: Development Build

```powershell
git clone <repository-url>
cd obsidian-ai-terminal
npm install
npm run build
npm run stage
```

Copy the `stage/obsidian-ai-terminal` directory to your Obsidian plugins directory.

## Usage Guide

### Open Terminal
- Click the **Terminal Icon** (terminal-square) in the left sidebar
- Or use the command palette: `Open AI Terminal`

### Launch AI Assistant
Type your installed AI CLI commands directly in the terminal:
```bash
# Claude Code
claude

# OpenAI Codex
codex

# Kimi Code
kimi

# Or any other command...
```

### Terminal Operations
- **New Tab**: Click the `+` button to run multiple AI sessions simultaneously
- **Switch Tabs**: Click tab names to switch between different sessions
- **Switch Directory**: Click the `workspace` button to select project directory
- **Drag and Drop**: Drag files into the terminal to auto-paste paths

### Keyboard Shortcuts
| Shortcut | Function |
|----------|----------|
| `Ctrl+C` (when selected) | Copy selected content |
| `Ctrl+V` | Paste clipboard content |
| `Right-click` | Paste |
| `Ctrl+Shift+C` | Open new tab in terminal (depends on Shell configuration) |

### Best Practices: AI-Assisted Note Creation

1. **Document Generation**: Use AI assistants in the terminal to generate content, directly output to Obsidian notes directory
2. **Real-time Editing**: Let AI modify current notes, view changes in real-time through Trace/Flip animations
3. **Knowledge Organization**: Use AI to analyze notes in your Vault, extract keywords, generate summaries
4. **Code + Documentation**: Write code while maintaining documentation, AI-assisted bidirectional sync

## Example Workflow

```bash
# 1. Launch Claude Code
claude

# 2. Have AI read current project notes and generate a weekly report
> Please read files under notes/projects/ and generate a weekly work report

# 3. Save the generated report to Obsidian
> Save the report to notes/reports/weekly-2024-01.md

# 4. View in Obsidian, Ink/Sweep animations elegantly present new content
```

## Technical Implementation

- **@xterm/xterm**: Professional-grade terminal rendering engine, ensuring terminal compatibility
- **node-pty**: Real Shell process, supports all TUI applications
- **CodeMirror 6 Extension**: Streaming text animation integrated into editor core
- **Obsidian API**: Deep integration with workspace and file system

## Limitations

- **Desktop Only**: Depends on node-pty native module, mobile not supported
- **Shell Support**: Windows defaults to PowerShell, macOS/Linux defaults to bash/zsh

## Project Structure

```
src/
├── main.ts              # Plugin entry
├── terminal-view.ts     # Multi-tab terminal view
├── terminal-session.ts  # node-pty session management
├── streaming-extension.ts  # Four fade-in animation effects
├── platform.ts          # Cross-platform Shell adaptation
└── dir-suggest-modal.ts # Working directory selector
```

## Development

```powershell
npm install    # Install dependencies
npm run check  # Type checking
npm run dev    # Development build (watch)
npm run build  # Production build
npm run stage  # Generate testable plugin
```

## Author

**wandaan** - [qiianxuan@gmail.com](mailto:qiianxuan@gmail.com)

---

*Let AI programming assistants seamlessly collaborate with Obsidian knowledge base, reshaping your creative workflow.*
