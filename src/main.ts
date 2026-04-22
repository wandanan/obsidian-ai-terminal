import { FileSystemAdapter, MarkdownView, Notice, Plugin, TFile, addIcon, WorkspaceLeaf } from "obsidian";
import { join } from "node:path";
import { assertDesktopOnly } from "./platform";
import { streamingExtension, triggerAnimationEffect } from "./streaming-extension";
import { TERMINAL_VIEW_TYPE, TerminalView } from "./terminal-view";
import { UI_MODE_VIEW_TYPE, UIModeView } from "./ui-mode/UIModeView";

// Add icon for UI mode
addIcon("bot", `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>`);

interface AIPluginSettings {
  defaultMode: 'terminal' | 'ui';
  preferredTool: string;
}

const DEFAULT_SETTINGS: AIPluginSettings = {
  defaultMode: 'terminal',
  preferredTool: 'claude',
};

export default class EmbeddedTerminalRehearsalPlugin extends Plugin {
  settings: AIPluginSettings;
  private pluginDir = "";
  private initialCwd = "";
  private recentlyCreated = new Set<string>();
  private animatedFiles = new Set<string>();

  async onload(): Promise<void> {
    // Load settings
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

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
      (leaf) => new TerminalView(leaf, this.pluginDir, this.initialCwd)
    );

    // Register UI Mode View (new)
    this.registerView(
      UI_MODE_VIEW_TYPE,
      (leaf) => this.createUIModeView(leaf)
    );

    // Register streaming text animation for AI-generated content
    this.registerEditorExtension(streamingExtension);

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
          setTimeout(() => {
            this.tryAnimateCreatedFile(leaf.view!.file!.path);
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
  }

  private createUIModeView(leaf: WorkspaceLeaf): UIModeView {
    return new UIModeView(leaf, {
      toolName: this.settings.preferredTool,
      cwd: this.initialCwd || this.getVaultPath(),
      onSwitchToTerminal: () => this.switchToTerminalView(),
    });
  }

  private buildSpawnConfig(cwd: string) {
    const isWin = process.platform === 'win32';
    return {
      shellPath: isWin ? 'powershell.exe' : (process.env.SHELL || '/bin/bash'),
      shellArgs: isWin ? ['-NoLogo'] : [],
      cwd,
      env: {
        ...process.env,
        TERM: 'xterm-256color',
      },
    };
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
    // Close UI view if open
    this.app.workspace.detachLeavesOfType(UI_MODE_VIEW_TYPE);

    const existingLeaf = this.app.workspace.getLeavesOfType(TERMINAL_VIEW_TYPE)[0];
    if (existingLeaf) {
      this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    await leaf.setViewState({ type: TERMINAL_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  private async activateUIView(): Promise<void> {
    // Close terminal view if open (optional - can have both)
    // this.app.workspace.detachLeavesOfType(TERMINAL_VIEW_TYPE);

    const existingLeaf = this.app.workspace.getLeavesOfType(UI_MODE_VIEW_TYPE)[0];
    if (existingLeaf) {
      this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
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
    this.app.workspace.detachLeavesOfType(TERMINAL_VIEW_TYPE);
    this.app.workspace.detachLeavesOfType(UI_MODE_VIEW_TYPE);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

/**
 * Get the first-level subdirectory under vaultRoot for a file.
 */
export function projectDirOf(vaultRoot: string, file: { path: string } | null): string {
  if (!file) return vaultRoot;
  const segments = file.path.split("/");
  if (segments.length > 1) {
    return join(vaultRoot, segments[0]);
  }
  return vaultRoot;
}

// Settings Tab
import { App, PluginSettingTab, Setting } from "obsidian";

class AISettingTab extends PluginSettingTab {
  plugin: EmbeddedTerminalRehearsalPlugin;

  constructor(app: App, plugin: EmbeddedTerminalRehearsalPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'AI Terminal Settings' });

    new Setting(containerEl)
      .setName('Default Mode')
      .setDesc('Choose which mode opens when clicking the ribbon icon')
      .addDropdown(dropdown =>
        dropdown
          .addOption('terminal', 'Terminal Mode')
          .addOption('ui', 'UI Mode (Chat)')
          .setValue(this.plugin.settings.defaultMode)
          .onChange(async (value) => {
            this.plugin.settings.defaultMode = value as 'terminal' | 'ui';
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Preferred AI Tool')
      .setDesc('Used for UI mode display name')
      .addText(text =>
        text
          .setPlaceholder('claude')
          .setValue(this.plugin.settings.preferredTool)
          .onChange(async (value) => {
            this.plugin.settings.preferredTool = value;
            await this.plugin.saveSettings();
          })
      );
  }
}
