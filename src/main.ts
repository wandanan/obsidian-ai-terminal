import "./core/polyfills";  // MUST be first — Electron renderer compat
import { FileSystemAdapter, MarkdownView, Notice, Plugin, TFile, addIcon, WorkspaceLeaf } from "obsidian";
import { assertDesktopOnly } from "./core/platform";
import { projectDirOf } from "./utils";
import { streamingExtension, triggerAnimationEffect } from "./streaming/streaming-extension";
import { createImageDropExtension } from "./editor/image-drop";
import { TERMINAL_VIEW_TYPE, TerminalView } from "./terminal/terminal-view";
import { UIModeView } from "./ui-mode/UIModeView";
import { UI_MODE_VIEW_TYPE } from "./ui-mode/types";
import { type AIPluginSettings, DEFAULT_SETTINGS, AISettingTab } from "./settings";
import { SessionRegistry } from "./core/session-registry";

// Add icon for UI mode
addIcon("bot", `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>`);

export default class EmbeddedTerminalRehearsalPlugin extends Plugin {
  settings!: AIPluginSettings;
  private pluginDir = "";
  private initialCwd = "";
  private recentlyCreated = new Set<string>();
  private animatedFiles = new Set<string>();

  async onload(): Promise<void> {
    // Initialize SessionRegistry before view registration
    SessionRegistry.getInstance();

    // Load settings
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

    // Wire cwd tracking after settings are loaded
    const registry = SessionRegistry.getInstance();
    registry.onCwdChange = (cwd) => this.recordRecentCwd(cwd);
    registry.onChange = () => this.saveSettings();
    registry.recentCwds = this.settings.recentCwds || [];

    // Restore persisted tab metadata so onOpen() can reattach them
    const openTabs = this.settings.openTabs || [];
    if (openTabs.length > 0) {
      registry.importMetaList(openTabs);
    }

    try {
      assertDesktopOnly();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      new Notice(message);
      return;
    }

    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      const vaultPath = adapter.getBasePath();
      this.pluginDir = `${vaultPath}/.obsidian/plugins/${this.manifest.id}`;
    }

    // Register Terminal View (existing)
    this.registerView(
      TERMINAL_VIEW_TYPE,
      (leaf) => new TerminalView(leaf, this.pluginDir, this.initialCwd, SessionRegistry.getInstance())
    );

    // Register UI Mode View (new)
    this.registerView(
      UI_MODE_VIEW_TYPE,
      (leaf) => this.createUIModeView(leaf)
    );

    // Register streaming text animation for AI-generated content
    this.registerEditorExtension(streamingExtension);

    // Register image drag-and-drop from system file manager
    this.registerEditorExtension(createImageDropExtension(this.app));

    // When a new file is created, record it so we can animate on first open
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        if (file instanceof TFile && file.extension === "md") {
          this.recentlyCreated.add(file.path);
          this.tryAnimateCreatedFile(file.path);
        }
      })
    );

    // Trigger when user first opens a recently created file
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (
          leaf?.view instanceof MarkdownView &&
          leaf.view.file &&
          this.recentlyCreated.has(leaf.view.file.path) &&
          !this.animatedFiles.has(leaf.view.file.path)
        ) {
          // Wait for CM6 editor to fully load content
          const filePath = (leaf.view as MarkdownView).file!.path;
          setTimeout(() => {
            this.tryAnimateCreatedFile(filePath);
          }, 200);
        }
      })
    );

    // Open Terminal command (existing)
    this.addCommand({
      id: "open-obsidian-ai-terminal",
      name: "Open AI Terminal",
      callback: async () => {
        this.captureInitialCwd();
        await this.activateTerminalView();
      }
    });

    // NEW: Open UI Mode command
    this.addCommand({
      id: "open-obsidian-ai-ui-mode",
      name: "Open AI Chat (UI Mode)",
      callback: async () => {
        this.captureInitialCwd();
        await this.activateUIView();
      }
    });

    // Ribbon icon - opens default mode
    this.addRibbonIcon("terminal-square", "Open AI Terminal", async () => {
      this.captureInitialCwd();
      if (this.settings.defaultMode === 'ui') {
        await this.activateUIView();
      } else {
        await this.activateTerminalView();
      }
    });

    // Add settings tab
    this.addSettingTab(new AISettingTab(this.app, this));

    // 默认加载 UI 模式（延迟避免热重载时视图冲突）
    this.app.workspace.onLayoutReady(() => {
      setTimeout(() => {
        this.captureInitialCwd();
        this.activateUIView();
      }, 300);
    });
  }

  private createUIModeView(leaf: WorkspaceLeaf): UIModeView {
    const cwd = this.settings.uiCwd || this.settings.recentCwds[0] || this.getVaultPath();
    return new UIModeView(leaf, {
      toolName: this.settings.preferredTool,
      cwd: cwd,
      pluginDir: this.pluginDir,
      onSwitchToTerminal: () => this.switchToTerminalView(),
      registry: SessionRegistry.getInstance(),
      permissionMode: this.settings.permissionMode,
      activeModelName: this.settings.activeModelName,
      onActiveModelChange: async (name: string) => {
        this.settings.activeModelName = name;
        await this.saveSettings();
      },
      enabledSkills: this.settings.enabledSkills,
      onSkillsChange: async (skills: string[]) => {
        this.settings.enabledSkills = skills;
        await this.saveSettings();
      },
      systemRules: this.settings.systemRules,
    });
  }

  /** 记录最近使用的 cwd（最多 3 个，去重去空，最近在先） */
  recordRecentCwd(cwd: string): void {
    if (!cwd) return;
    this.settings.recentCwds = [
      cwd,
      ...this.settings.recentCwds.filter(p => p && p !== cwd),
    ].slice(0, 3);
    SessionRegistry.getInstance().recentCwds = this.settings.recentCwds;
    this.saveSettings();
  }

  private getVaultPath(): string {
    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      return adapter.getBasePath();
    }
    return '';
  }

  private captureInitialCwd(): void {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    this.initialCwd = projectDirOf(adapter.getBasePath(), this.app.workspace.getActiveFile());
  }

  private async activateTerminalView(): Promise<void> {
    // 初次初始化或从最近 cwd 恢复
    if (!this.settings.terminalCwd) {
      this.settings.terminalCwd = this.settings.recentCwds[0] || this.initialCwd || this.getVaultPath();
      await this.saveSettings();
    }
    // 记录此 cwd 到最近列表
    this.recordRecentCwd(this.settings.terminalCwd);

    const existingLeaf = this.app.workspace.getLeavesOfType(TERMINAL_VIEW_TYPE)[0];
    if (existingLeaf) {
      this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: TERMINAL_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  private async activateUIView(): Promise<void> {
    // 初次初始化或从最近 cwd 恢复
    if (!this.settings.uiCwd) {
      this.settings.uiCwd = this.settings.recentCwds[0] || this.initialCwd || this.getVaultPath();
      await this.saveSettings();
    }
    // 记录此 cwd 到最近列表
    this.recordRecentCwd(this.settings.uiCwd);

    const existingLeaf = this.app.workspace.getLeavesOfType(UI_MODE_VIEW_TYPE)[0];
    if (existingLeaf) {
      this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: UI_MODE_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  private async switchToTerminalView(): Promise<void> {
    // Find the active UI mode leaf and switch it to terminal
    const activeLeaf = this.app.workspace.getActiveViewOfType(UIModeView)?.leaf;
    if (activeLeaf) {
      await activeLeaf.setViewState({ type: TERMINAL_VIEW_TYPE, active: true });
    } else {
      // Fallback: close UI view and open terminal
      await this.activateTerminalView();
    }
  }

  private tryAnimateCreatedFile(filePath: string): void {
    // Already animated or in progress — skip
    if (this.animatedFiles.has(filePath)) return;

    const attempt = (): boolean => {
      if (this.animatedFiles.has(filePath)) return true;
      const leaves = this.app.workspace.getLeavesOfType("markdown");
      for (const leaf of leaves) {
        if (leaf.view instanceof MarkdownView && leaf.view.file?.path === filePath) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const cm = (leaf.view.editor as any).cm;
          if (cm) {
            this.animatedFiles.add(filePath);
            this.recentlyCreated.delete(filePath);
            cm.dispatch({ effects: [triggerAnimationEffect.of(undefined)] });
            return true;
          }
        }
      }
      return false;
    };

    // Try immediately, then retry with longer delays
    if (attempt()) return;
    setTimeout(attempt, 200);
    setTimeout(attempt, 500);
    setTimeout(attempt, 1000);
  }

  async onunload(): Promise<void> {
    // Save current state before destroying sessions
    this.settings.openTabs = SessionRegistry.getInstance().exportMetaList()
      .filter(isPersistableTab);
    await this.saveData(this.settings);

    SessionRegistry.getInstance().disposeAll();
    this.app.workspace.detachLeavesOfType(TERMINAL_VIEW_TYPE);
    this.app.workspace.detachLeavesOfType(UI_MODE_VIEW_TYPE);
  }

  /** 实时推送系统规则到所有活跃 UI Chat 视图 */
  applySystemRules(rules: string): void {
    this.settings.systemRules = rules;
    const leaves = this.app.workspace.getLeavesOfType(UI_MODE_VIEW_TYPE);
    for (const leaf of leaves) {
      if (leaf.view instanceof UIModeView) {
        leaf.view.updateSystemRules(rules);
      }
    }
  }

  async saveSettings() {
    this.settings.openTabs = SessionRegistry.getInstance().exportMetaList()
      .filter(isPersistableTab);
    await this.saveData(this.settings);
  }
}

function isPersistableTab(m: { type: string; sessionId: string | null }): boolean {
  return m.type === "ui" && m.sessionId !== null;
}
