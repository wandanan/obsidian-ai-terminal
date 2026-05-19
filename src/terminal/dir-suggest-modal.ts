import { App, FuzzySuggestModal } from "obsidian";
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";

export class DirSuggestModal extends FuzzySuggestModal<string> {
  private readonly vaultRoot: string;
  private readonly recentCwds: string[];
  private readonly onChooseDir: (path: string) => void;

  constructor(
    app: App,
    vaultRoot: string,
    onChooseDir: (path: string) => void,
    recentCwds: string[] = []
  ) {
    super(app);
    this.vaultRoot = vaultRoot;
    this.recentCwds = (recentCwds || []).filter(p => p && p !== vaultRoot);
    this.onChooseDir = onChooseDir;
    this.setPlaceholder("Select a workspace directory…");
    this.setTitle("Workspace Directory");
  }

  getItems(): string[] {
    const items: string[] = [];

    // Recent cwds at top
    for (const dir of this.recentCwds) {
      if (items.indexOf(dir) === -1) items.push(dir);
    }

    // Vault root subdirectories
    try {
      const entries = readdirSync(this.vaultRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          items.push(join(this.vaultRoot, entry.name));
        }
      }
    } catch (err) {
      console.error("[DirSuggestModal] readdirSync failed:", this.vaultRoot, err);
    }

    return items;
  }

  getItemText(item: string): string {
    const prefix = this.recentCwds.indexOf(item) !== -1 ? '★ ' : '';
    return `${prefix}${basename(item)}`;
  }

  onChooseItem(item: string, _evt: MouseEvent | KeyboardEvent): void {
    this.onChooseDir(item);
  }
}
