// AtFileMenu.ts — @ file reference menu for the UI Mode input system
// Triggered by typing "@" in the input bar, shows a filterable file picker
// that produces FileMention chips on selection.

import type { App, TFile } from "obsidian";

// ── Public interface ──

export interface FileItem {
  path: string;      // "src/main.ts"
  name: string;      // "main.ts"
  directory: string;  // "src/"
}

// ── AtFileMenu ──

export class AtFileMenu {
  private containerEl: HTMLDivElement;
  private menuEl: HTMLDivElement;
  private allFiles: FileItem[] = [];
  private filteredFiles: FileItem[] = [];
  private highlightedIndex = 0;
  private isOpen = false;
  private selectCallback: ((file: FileItem) => void) | null = null;
  private app: App;

  private cwd: string = "";

  constructor(parentEl: HTMLElement, app: App) {
    this.app = app;

    // Container — positioned absolutely above the input area
    this.containerEl = parentEl.createDiv({ cls: "input-menu" });
    this.containerEl.style.display = "none";

    // Scrollable list inside the container
    this.menuEl = this.containerEl.createDiv({ cls: "input-menu-list" });
  }

  /** Set the current working directory for file scope */
  setCwd(cwd: string): void {
    if (this.cwd === cwd) return;
    this.cwd = cwd;
    this.loadFiles();
  }

  // ── File list loading ──

  private loadFiles(): void {
    const files = this.app.vault.getFiles();
    // Convert absolute filesystem cwd to vault-relative path
    let cwdPrefix = "";
    if (this.cwd) {
      const adapter = this.app.vault.adapter;
      const vaultRoot = (adapter as any).getBasePath?.() || "";
      if (vaultRoot && this.cwd.startsWith(vaultRoot)) {
        cwdPrefix = this.cwd.substring(vaultRoot.length).replace(/\\/g, "/").replace(/^\/+/, "");
        if (cwdPrefix && !cwdPrefix.endsWith("/")) cwdPrefix += "/";
      }
    }

    this.allFiles = files
      .filter((f: TFile) => {
        if (f.extension !== "md") return false;
        if (f.path.startsWith(".obsidian")) return false;
        // If cwd is set, only show files under that directory
        if (cwdPrefix && !f.path.startsWith(cwdPrefix)) return false;
        return true;
      })
      .map((f: TFile) => {
        const parentPath = f.parent?.path || "";
        // Show path relative to cwd
        const displayPath = cwdPrefix && parentPath.startsWith(cwdPrefix.replace(/\/$/, ""))
          ? parentPath.substring(cwdPrefix.length) || "/"
          : parentPath || "";
        return {
          path: f.path,
          name: f.name,
          directory: displayPath ? (displayPath.endsWith("/") ? displayPath : displayPath + "/") : "",
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ── Public API ──

  open(query: string): void {
    if (this.isOpen) {
      this.filter(query);
      return;
    }
    this.isOpen = true;
    this.highlightedIndex = 0;
    this.containerEl.style.display = "block";
    this.filter(query);
  }

  close(): void {
    this.isOpen = false;
    this.containerEl.style.display = "none";
    this.filteredFiles = [];
    this.highlightedIndex = 0;
  }

  filter(query: string): void {
    const q = query.toLowerCase();
    if (!q) {
      // Show all files when query is empty
      this.filteredFiles = this.allFiles.slice(0, 100); // cap at 100 for perf
    } else {
      this.filteredFiles = this.allFiles.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.path.toLowerCase().includes(q)
      ).slice(0, 100);
    }

    // Auto-close if no matches — don't block Enter for unrecognized @ references
    if (this.filteredFiles.length === 0) {
      this.close();
      return;
    }

    // Clamp highlighted index
    if (this.highlightedIndex >= this.filteredFiles.length) {
      this.highlightedIndex = Math.max(0, this.filteredFiles.length - 1);
    }

    this.render();
  }

  moveUp(): void {
    if (!this.isOpen || this.filteredFiles.length === 0) return;
    if (this.highlightedIndex > 0) {
      this.highlightedIndex--;
      this.render();
      this.scrollHighlightedIntoView();
    }
  }

  moveDown(): void {
    if (!this.isOpen || this.filteredFiles.length === 0) return;
    if (this.highlightedIndex < this.filteredFiles.length - 1) {
      this.highlightedIndex++;
      this.render();
      this.scrollHighlightedIntoView();
    }
  }

  selectCurrent(): FileItem | null {
    if (!this.isOpen || this.filteredFiles.length === 0) {
      this.close();
      return null;
    }
    const file = this.filteredFiles[this.highlightedIndex];
    if (file && this.selectCallback) {
      this.selectCallback(file);
    }
    this.close();
    return file ?? null;
  }

  onItemSelected(callback: (file: FileItem) => void): void {
    this.selectCallback = callback;
  }

  get visible(): boolean {
    return this.isOpen;
  }

  // ── Rendering ──

  private render(): void {
    this.menuEl.empty();

    if (this.filteredFiles.length === 0) {
      this.menuEl.createDiv({ cls: "menu-item menu-item-empty", text: "无匹配文件" });
      return;
    }

    for (let i = 0; i < this.filteredFiles.length; i++) {
      const file = this.filteredFiles[i];
      const item = this.menuEl.createDiv({
        cls: "menu-item" + (i === this.highlightedIndex ? " is-highlighted" : ""),
      });

      item.createSpan({ cls: "menu-item-label", text: file.name });
      if (file.directory) {
        item.createSpan({ cls: "menu-item-desc", text: file.directory });
      }

      // Click to select
      const idx = i;
      item.addEventListener("mousedown", (e) => {
        e.preventDefault(); // prevent input blur
        this.highlightedIndex = idx;
        this.selectCurrent();
      });

      // Hover highlight
      item.addEventListener("mouseenter", () => {
        this.highlightedIndex = idx;
        this.updateHighlight();
      });
    }
  }

  private updateHighlight(): void {
    const items = this.menuEl.querySelectorAll(".menu-item");
    items.forEach((el, i) => {
      if (i === this.highlightedIndex) {
        el.addClass("is-highlighted");
      } else {
        el.removeClass("is-highlighted");
      }
    });
  }

  private scrollHighlightedIntoView(): void {
    const highlighted = this.menuEl.querySelector(".menu-item.is-highlighted");
    if (highlighted) {
      highlighted.scrollIntoView({ block: "nearest" });
    }
  }
}
