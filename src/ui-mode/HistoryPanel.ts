// HistoryPanel.ts — Session history browser (recent conversations)

import { type App, FileSystemAdapter } from "obsidian";
import { listSessions, type SDKSessionInfo } from "@anthropic-ai/claude-agent-sdk";

const HISTORY_PANEL_CSS = `
/* ═══ History Panel ═══ */
.ai-terminal-ui-mode .ui-mode-history-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 999;
  background: transparent;
}
.ai-terminal-ui-mode .ui-mode-history-panel {
  position: absolute;
  top: 36px;
  left: 4px;
  width: 360px;
  max-height: 420px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.15);
  z-index: 1000;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.ai-terminal-ui-mode .ui-mode-history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border);
}
.ai-terminal-ui-mode .ui-mode-history-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-history-close {
  padding: 2px 6px;
  font-size: 16px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.ai-terminal-ui-mode .ui-mode-history-close:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}
.ai-terminal-ui-mode .ui-mode-history-search {
  padding: 8px 14px;
  border-bottom: 1px solid var(--color-border);
}
.ai-terminal-ui-mode .ui-mode-history-search input {
  width: 100%;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-alt);
  color: var(--color-text);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}
.ai-terminal-ui-mode .ui-mode-history-search input:focus {
  border-color: var(--color-accent);
}
.ai-terminal-ui-mode .ui-mode-history-list {
  flex: 1;
  overflow-y: auto;
  max-height: 320px;
}
.ai-terminal-ui-mode .ui-mode-history-item {
  display: flex;
  align-items: flex-start;
  padding: 10px 14px;
  cursor: pointer;
  border-bottom: 1px solid var(--color-border);
  transition: background 0.1s ease;
  gap: 10px;
}
.ai-terminal-ui-mode .ui-mode-history-item:hover {
  background: var(--color-surface-hover);
}
.ai-terminal-ui-mode .ui-mode-history-item-icon {
  font-size: 14px;
  flex-shrink: 0;
  margin-top: 2px;
}
.ai-terminal-ui-mode .ui-mode-history-item-body {
  flex: 1;
  min-width: 0;
}
.ai-terminal-ui-mode .ui-mode-history-item-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-terminal-ui-mode .ui-mode-history-item-meta {
  font-size: 11px;
  color: var(--color-text-muted);
  margin-top: 2px;
  display: flex;
  gap: 8px;
}
.ai-terminal-ui-mode .ui-mode-history-item-cwd {
  font-family: var(--font-monospace);
  font-size: 10px;
  color: var(--color-text-muted);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-terminal-ui-mode .ui-mode-history-item-preview {
  font-size: 11px;
  color: var(--color-text-muted);
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-style: italic;
}
.ai-terminal-ui-mode .ui-mode-history-item-delete {
  padding: 2px 6px;
  font-size: 14px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 4px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.1s ease;
}
.ai-terminal-ui-mode .ui-mode-history-item:hover .ui-mode-history-item-delete {
  opacity: 1;
}
.ai-terminal-ui-mode .ui-mode-history-item-delete:hover {
  background: var(--color-surface-hover);
  color: var(--color-danger);
}
.ai-terminal-ui-mode .ui-mode-history-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 12px;
}
`;

let stylesInjected = false;

export function injectHistoryPanelStyles(doc: Document): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const id = "ai-terminal-history-panel-styles";
  if (doc.getElementById(id)) return;
  const style = doc.createElement("style");
  style.id = id;
  style.textContent = HISTORY_PANEL_CSS;
  doc.head.appendChild(style);
}

export class HistoryPanel {
  private panelEl: HTMLDivElement | null = null;
  private overlayEl: HTMLElement | null = null;
  private contentEl: HTMLElement;
  private app: App;
  private cwd: string;
  private recentCwds: string[];
  private onResumeSession: (cwd: string, sessionId: string) => string;

  constructor(
    contentEl: HTMLElement,
    app: App,
    cwd: string,
    recentCwds: string[],
    onResumeSession: (cwd: string, sessionId: string) => string,
  ) {
    this.contentEl = contentEl;
    this.app = app;
    this.cwd = cwd;
    this.recentCwds = recentCwds;
    this.onResumeSession = onResumeSession;
  }

  async toggle(): Promise<void> {
    if (this.panelEl) {
      this.close();
    } else {
      await this.render();
    }
  }

  close(): void {
    if (this.overlayEl) {
      this.overlayEl.remove();
      this.overlayEl = null;
    }
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
    }
  }

  private async render(): Promise<void> {
    this.close();

    const overlay = this.contentEl.createDiv({ cls: "ui-mode-history-overlay" });
    overlay.addEventListener("click", () => this.close());
    this.overlayEl = overlay;

    const panel = this.contentEl.createDiv({ cls: "ui-mode-history-panel" });
    this.panelEl = panel;

    const header = panel.createDiv({ cls: "ui-mode-history-header" });
    header.createSpan({ cls: "ui-mode-history-title", text: "最近对话" });
    const closeBtn = header.createEl("button", { cls: "ui-mode-history-close", text: "×" });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.close();
    });

    const searchContainer = panel.createDiv({ cls: "ui-mode-history-search" });
    const searchInput = searchContainer.createEl("input", { type: "text", placeholder: "搜索..." });

    const listEl = panel.createDiv({ cls: "ui-mode-history-list" });
    listEl.createDiv({ cls: "ui-mode-history-empty", text: "加载中..." });

    const adapter = this.app.vault.adapter;
    const vaultRoot = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "";
    // Query from all workspace directories: vault root + recent cwds, deduped
    const dirs = [vaultRoot, ...this.recentCwds.filter(d => d && d !== vaultRoot)];
    const seen = new Set<string>();
    const allSessions: SDKSessionInfo[] = [];
    for (const dir of dirs.slice(0, 10)) {
      try {
        const batch = await listSessions({ dir, limit: 30 });
        for (const s of batch) {
          if (!seen.has(s.sessionId)) {
            seen.add(s.sessionId);
            allSessions.push(s);
          }
        }
      } catch {
        // skip directories that fail
      }
    }
    // Sort by most recent first
    allSessions.sort((a, b) => b.lastModified - a.lastModified);
    const sessions = allSessions.slice(0, 50);

    const renderFiltered = (filter: string) => {
      listEl.empty();
      const filtered = filter
        ? sessions.filter(
            (s) =>
              (s.customTitle || s.summary || "").toLowerCase().includes(filter.toLowerCase()) ||
              (s.firstPrompt || "").toLowerCase().includes(filter.toLowerCase())
          )
        : sessions;

      if (filtered.length === 0) {
        listEl.createDiv({ cls: "ui-mode-history-empty", text: "暂无对话记录" });
        return;
      }
      for (const s of filtered) {
        this.renderItem(listEl, s);
      }
    };

    renderFiltered("");
    searchInput.addEventListener("input", () => renderFiltered(searchInput.value));
    searchInput.focus();
  }

  private renderItem(listEl: HTMLElement, session: SDKSessionInfo): void {
    const item = listEl.createDiv({ cls: "ui-mode-history-item" });
    const title = session.customTitle || session.summary || "未命名对话";

    item.createSpan({ cls: "ui-mode-history-item-icon", text: "📁" });
    const body = item.createDiv({ cls: "ui-mode-history-item-body" });
    body.createDiv({ cls: "ui-mode-history-item-title", text: title });

    const meta = body.createDiv({ cls: "ui-mode-history-item-meta" });
    meta.createSpan({ text: formatRelativeTime(session.lastModified) });

    if (session.cwd) {
      body.createDiv({ cls: "ui-mode-history-item-cwd", text: session.cwd });
    }
    if (session.firstPrompt) {
      body.createDiv({ cls: "ui-mode-history-item-preview", text: session.firstPrompt });
    }

    const deleteBtn = item.createEl("button", { cls: "ui-mode-history-item-delete", text: "🗑" });
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.deleteSession(session, item);
    });

    item.addEventListener("click", () => {
      this.resume(session);
    });
  }

  private deleteSession(session: SDKSessionInfo, itemEl: HTMLElement): void {
    try {
      const fs = require("fs");
      const path = require("path");

      const cwd = session.cwd || this.cwd;
      const homeDir = process.env.HOME || process.env.USERPROFILE || "";
      const claudeProjectsDir = path.join(homeDir, ".claude", "projects");

      let projectPath = "";

      if (fs.existsSync(claudeProjectsDir)) {
        const entries = fs.readdirSync(claudeProjectsDir);
        for (const entry of entries) {
          const entryPath = path.join(claudeProjectsDir, entry);
          if (!fs.statSync(entryPath).isDirectory()) continue;
          const sessionFile = path.join(entryPath, `${session.sessionId}.jsonl`);
          if (fs.existsSync(sessionFile)) {
            projectPath = entryPath;
            break;
          }
        }
      }

      if (projectPath) {
        const sessionFile = path.join(projectPath, `${session.sessionId}.jsonl`);
        const sessionDir = path.join(projectPath, session.sessionId);

        if (fs.existsSync(sessionFile)) fs.unlinkSync(sessionFile);
        if (fs.existsSync(sessionDir)) fs.rmSync(sessionDir, { recursive: true, force: true });
      }

      itemEl.remove();
    } catch (err) {
      console.error("[ui-mode] Failed to delete session:", err);
    }
  }

  private resume(session: SDKSessionInfo): void {
    this.close();
    this.onResumeSession(session.cwd || this.cwd, session.sessionId);
  }
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes}分钟前`;
  if (hours < 24) return `${hours}小时前`;
  if (days < 7) return `${days}天前`;
  if (days < 30) return `${days}天前`;
  return new Date(timestamp).toLocaleDateString("zh-CN");
}
