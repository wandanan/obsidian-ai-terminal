import { App, FuzzySuggestModal } from "obsidian";
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";

const VAULT_ROOT_SENTINEL = "__VAULT_ROOT__";

export class DirSuggestModal extends FuzzySuggestModal<string> {
  private readonly currentCwd: string;
  private readonly vaultRoot: string;
  private readonly onChooseDir: (path: string) => void;

  constructor(
    app: App,
    currentCwd: string,
    vaultRoot: string,
    onChooseDir: (path: string) => void
  ) {
    super(app);
    this.currentCwd = currentCwd;
    this.vaultRoot = vaultRoot;
    this.onChooseDir = onChooseDir;
    this.setPlaceholder("Select a directory…");
    this.setTitle("Terminal working directory");
  }

  getItems(): string[] {
    const items: string[] = [];

    // Always offer vault root
    if (this.currentCwd !== this.vaultRoot) {
      items.push(VAULT_ROOT_SENTINEL);
    }

    try {
      const entries = readdirSync(this.currentCwd, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          items.push(join(this.currentCwd, entry.name));
        }
      }
    } catch (err) {
      console.error("[DirSuggestModal] readdirSync failed:", this.currentCwd, err);
    }

    return items;
  }

  getItemText(item: string): string {
    if (item === VAULT_ROOT_SENTINEL) {
      return `\u2191 Vault Root (${basename(this.vaultRoot)})`;
    }
    return basename(item);
  }

  onChooseItem(item: string, _evt: MouseEvent | KeyboardEvent): void {
    if (item === VAULT_ROOT_SENTINEL) {
      this.onChooseDir(this.vaultRoot);
    } else {
      this.onChooseDir(item);
    }
  }
}
