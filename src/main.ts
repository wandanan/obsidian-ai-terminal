import { FileSystemAdapter, MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { join } from "node:path";
import { assertDesktopOnly } from "./platform";
import { streamingExtension, triggerAnimationEffect } from "./streaming-extension";
import { TERMINAL_VIEW_TYPE, TerminalView } from "./terminal-view";

export default class EmbeddedTerminalRehearsalPlugin extends Plugin {
  private pluginDir = "";
  private initialCwd = "";
  private recentlyCreated = new Set<string>();
  private animatedFiles = new Set<string>();

  async onload(): Promise<void> {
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

    this.registerView(
      TERMINAL_VIEW_TYPE,
      (leaf) => new TerminalView(leaf, this.pluginDir, this.initialCwd)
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

    this.addCommand({
      id: "open-obsidian-ai-terminal",
      name: "Open AI Terminal",
      callback: async () => {
        this.captureInitialCwd();
        await this.activateView();
      }
    });

    this.addRibbonIcon("terminal-square", "Open AI Terminal", async () => {
      this.captureInitialCwd();
      await this.activateView();
    });
  }

  async onunload(): Promise<void> {
    this.app.workspace.detachLeavesOfType(TERMINAL_VIEW_TYPE);
  }

  /** Capture the active file's directory BEFORE the terminal view takes focus.
   *  Only goes one level deep from vault root (the "project" directory). */
  private captureInitialCwd(): void {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    this.initialCwd = projectDirOf(adapter.getBasePath(), this.app.workspace.getActiveFile());
  }

  /** Find the editor showing a newly created file and trigger streaming animation. */
  private tryAnimateCreatedFile(filePath: string): void {
    // Already animated or in progress — skip
    if (this.animatedFiles.has(filePath)) return;

    const attempt = (): boolean => {
      if (this.animatedFiles.has(filePath)) return true; // already done by another timer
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

  private async activateView(): Promise<void> {
    const existingLeaf = this.app.workspace.getLeavesOfType(TERMINAL_VIEW_TYPE)[0];
    if (existingLeaf) {
      this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    await leaf.setViewState({ type: TERMINAL_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }
}

/**
 * Get the first-level subdirectory under vaultRoot for a file.
 * e.g. vaultRoot=D:\fl_work, file.path="where-is-stupid/docs/readme.md"
 *      → D:\fl_work\where-is-stupid
 */
export function projectDirOf(vaultRoot: string, file: { path: string } | null): string {
  if (!file) return vaultRoot;
  const segments = file.path.split("/");
  if (segments.length > 1) {
    return join(vaultRoot, segments[0]);
  }
  return vaultRoot;
}
