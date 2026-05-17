import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { FileSystemAdapter, ItemView, Notice, WorkspaceLeaf } from "obsidian";
import { basename } from "node:path";
import { projectDirOf } from "../utils";
import { DirSuggestModal } from "./dir-suggest-modal";
import { TerminalSession } from "./terminal-session";
import { createTerminalInstance, fitAndResize } from "./terminal-xterm";
import { attachClipboardHandlers } from "./terminal-clipboard";
import { UI_MODE_VIEW_TYPE } from "../ui-mode/UIModeView";
import { SessionRegistry, TerminalSessionEntry } from "../core/session-registry";
import { ModelManager, type ModelConfig } from "../ui-mode/models/ModelManager";

export const TERMINAL_VIEW_TYPE = "obsidian-ai-terminal";

interface TerminalTab {
  id: string;
  cwd: string;
  session: TerminalSession;
  xterm: Terminal;
  fitAddon: FitAddon;
  containerEl: HTMLDivElement;
  disposables: { dispose(): void }[];
  resizeObserver: ResizeObserver;
  tabBtnEl: HTMLDivElement;
  closeBtnEl: HTMLButtonElement;
}

export class TerminalView extends ItemView {
  private tabs: TerminalTab[] = [];
  private activeTabId: string | null = null;
  private tabCounter = 0;
  private tabBarEl: HTMLDivElement | null = null;
  private surfaceEl: HTMLDivElement | null = null;
  private statusEl: HTMLDivElement | null = null;
  private warningEl: HTMLDivElement | null = null;
  private cwdButtonEl: HTMLButtonElement | null = null;
  private pluginDir: string;
  private vaultRoot = "";
  private initialCwd = "";
  private registry: SessionRegistry;

  // Model management
  private modelManager: ModelManager;
  private activeModelConfig: ModelConfig | null = null;
  private modelSelectorEl: HTMLSelectElement | null = null;
  private onActiveModelChange: (name: string) => void;

  constructor(
    leaf: WorkspaceLeaf,
    pluginDir: string,
    initialCwd: string,
    registry: SessionRegistry,
    activeModelName: string,
    onActiveModelChange: (name: string) => void
  ) {
    super(leaf);
    this.pluginDir = pluginDir;
    this.initialCwd = initialCwd;
    this.registry = registry;
    this.onActiveModelChange = onActiveModelChange;

    const homeDir = process.env.HOME || process.env.USERPROFILE || '';
    this.modelManager = new ModelManager(homeDir);

    if (activeModelName) {
      const config = this.modelManager.getModel(activeModelName);
      if (config) {
        this.activeModelConfig = config;
      }
    }
  }

  getViewType(): string {
    return TERMINAL_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Terminal";
  }

  getIcon(): string {
    return "terminal-square";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("ai-terminal-view");

    const adapter = this.app.vault.adapter;
    if (adapter instanceof FileSystemAdapter) {
      this.vaultRoot = adapter.getBasePath();
    }

    // Tab bar: [tab1] [tab2] ... [+] [workspace]
    this.tabBarEl = this.contentEl.createDiv({ cls: "ai-terminal-tabbar" });

    // "+" button in tab bar
    const newTabBtn = this.tabBarEl.createEl("button", {
      cls: "ai-terminal-newtab-btn",
      text: "+",
    });
    newTabBtn.title = "New terminal";
    newTabBtn.addEventListener("click", () => {
      this.addTerminal(this.getCurrentFileDir());
    });

    // Workspace picker button — right-aligned next to UI switch
    this.cwdButtonEl = this.tabBarEl.createEl("button", {
      cls: "ai-terminal-cwd-btn",
      text: "workspace",
    });
    this.cwdButtonEl.title = this.vaultRoot;
    this.cwdButtonEl.style.cssText = "margin-left: auto;";
    this.cwdButtonEl.addEventListener("click", () => {
      this.openDirPicker();
    });

    // Mode switch button - switch to UI mode
    const modeSwitchBtn = this.tabBarEl.createEl("button", {
      cls: "ai-terminal-mode-btn",
      text: "UI",
    });
    modeSwitchBtn.title = "Switch to UI Chat Mode";
    modeSwitchBtn.style.cssText = `
      padding: 4px 12px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 4px;
      background: var(--interactive-accent);
      color: var(--text-on-accent);
      border: none;
      cursor: pointer;
      min-width: 40px;
    `;
    modeSwitchBtn.addEventListener("click", () => {
      this.switchToUIMode();
    });

    // Model selector in tab bar (right-aligned before cwd button)
    this.renderModelSelector();

    this.warningEl = this.contentEl.createDiv({ cls: "ai-terminal-warning" });
    this.surfaceEl = this.contentEl.createDiv({ cls: "ai-terminal-surface" });
    this.statusEl = this.contentEl.createDiv({ cls: "ai-terminal-status" });

    // Drag-and-drop: accept file drops to paste file paths into active terminal
    this.surfaceEl.addEventListener("dragover", (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    });
    this.surfaceEl.addEventListener("drop", (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const tab = this.getActiveTab();
      if (!tab || !e.dataTransfer) return;

      const paths: string[] = [];

      // Try multiple sources for file paths
      // 1. Try dataTransfer files (Electron may have path property)
      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          const file = files[i] as unknown as Record<string, string>;
          const filePath = file.path;
          if (filePath) {
            paths.push(filePath);
          }
        }
      }

      // 2. Try text/uri-list format
      if (paths.length === 0) {
        const uriList = e.dataTransfer.getData("text/uri-list");
        if (uriList) {
          const uris = uriList.split("\n").filter(line => line && !line.startsWith("#"));
          for (const uri of uris) {
            // Convert file:// URL to path
            if (uri.startsWith("file:///")) {
              const decoded = decodeURIComponent(uri.slice(8));
              paths.push(decoded);
            } else if (uri.startsWith("file://localhost/")) {
              const decoded = decodeURIComponent(uri.slice(17));
              paths.push(decoded);
            }
          }
        }
      }

      // 3. Try text/plain format (may contain paths)
      if (paths.length === 0) {
        const plainText = e.dataTransfer.getData("text/plain");
        if (plainText) {
          // Check if it looks like a file path
          const lines = plainText.split("\n").map(l => l.trim()).filter(l => l);
          for (const line of lines) {
            if (/^[a-zA-Z]:[/\\]/.test(line) || /^[/\\]/.test(line) || line.includes("/") || line.includes("\\")) {
              paths.push(line);
            }
          }
        }
      }

      // 4. Try items (for Obsidian internal drags)
      if (paths.length === 0 && e.dataTransfer.items) {
        for (let i = 0; i < e.dataTransfer.items.length; i++) {
          const item = e.dataTransfer.items[i];
          if (item.kind === "string") {
            item.getAsString((str) => {
              if (str) {
                // Obsidian may provide file path as string
                tab.session.write(str + " ");
              }
            });
            return; // async handling
          }
        }
      }

      if (paths.length > 0) {
        tab.session.write(paths.join(" "));
      }
    });

    // ResizeObserver on surface — refit active tab
    const ro = new ResizeObserver(() => {
      const tab = this.getActiveTab();
      if (tab) {
        fitAndResize(tab.fitAddon, tab.session);
      }
    });
    ro.observe(this.surfaceEl);

    // Wait for layout
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });

    // Check registry for existing (detached) terminal sessions to reattach
    const terminalMetas = this.registry.list("terminal");
    if (terminalMetas.length > 0) {
      for (const meta of terminalMetas) {
        const entry = this.registry.getEntry<TerminalSessionEntry>(meta.id);
        if (entry && entry.type === "terminal") {
          this.reattachTerminalTab(entry);
        }
      }
      // Switch to last active tab or the first tab
      const lastActiveId = this.registry.getLastActiveEntryId("terminal");
      if (lastActiveId && this.tabs.find((t) => t.id === lastActiveId)) {
        this.switchToTab(lastActiveId);
      } else if (this.tabs.length > 0) {
        this.switchToTab(this.tabs[0].id);
      }
    } else {
      // Open the first terminal using cwd captured before view took focus
      this.addTerminal(this.initialCwd || this.getCurrentFileDir());
    }
  }

  async onClose(): Promise<void> {
    for (const tab of this.tabs) {
      this.registry.detach(tab.id);
      this.cleanupTabDOM(tab);
    }
    this.tabs = [];
    this.activeTabId = null;
  }

  private getActiveTab(): TerminalTab | undefined {
    return this.tabs.find((t) => t.id === this.activeTabId);
  }

  /** Detect the first-level project directory of the currently active file. */
  private getCurrentFileDir(): string {
    return projectDirOf(this.vaultRoot, this.app.workspace.getActiveFile());
  }

  /** Re-attach an existing (detached) terminal session with new xterm DOM. */
  private reattachTerminalTab(entry: TerminalSessionEntry): void {
    if (!this.surfaceEl || !this.statusEl || !this.warningEl || !this.tabBarEl) {
      return;
    }

    const id = entry.id;
    const tabCwd = entry.cwd;

    try {
      // Container for this tab's xterm
      const containerEl = this.surfaceEl.createDiv({ cls: "ai-terminal-tab-container" });
      containerEl.style.display = "none";

      const { xterm, fitAddon } = createTerminalInstance(containerEl);

      const disposables: { dispose(): void }[] = [];

      disposables.push(
        xterm.onData((data) => { entry.session.write(data); })
      );
      disposables.push(
        entry.session.onData((data) => { xterm.write(data); })
      );
      disposables.push(
        entry.session.onExit((message) => {
          if (this.activeTabId === id) {
            this.statusEl?.setText(message);
          }
          xterm.writeln(`\r\n${message}`);
        })
      );

      // Clipboard handlers (Ctrl+C/V, paste, right-click)
      const clipboardHandlers = attachClipboardHandlers(xterm, entry.session, containerEl);
      disposables.push(clipboardHandlers);

      // Per-tab resize observer
      const resizeObserver = new ResizeObserver(() => {
        if (this.activeTabId === id) {
          fitAndResize(fitAddon, entry.session);
        }
      });
      resizeObserver.observe(containerEl);

      // Tab button in tab bar (insert before "+" button)
      const tabBtnEl = this.tabBarEl.createDiv({ cls: "terminal-tab-btn", attr: { "data-tab-id": id } });
      const tabLabel = tabBtnEl.createSpan({ text: basename(tabCwd) });
      tabLabel.title = tabCwd;
      const closeBtnEl = tabBtnEl.createEl("button", {
        cls: "terminal-tab-close",
        attr: { type: "button" },
      });
      closeBtnEl.textContent = "×";
      closeBtnEl.title = "Close terminal";
      closeBtnEl.addEventListener("click", (e: MouseEvent) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.closeTab(id);
      });
      tabBtnEl.addEventListener("click", () => {
        this.switchToTab(id);
      });

      // Insert tab button before the "+" button
      const plusBtn = this.tabBarEl.querySelector(".ai-terminal-newtab-btn");
      if (plusBtn) {
        this.tabBarEl.insertBefore(tabBtnEl, plusBtn);
      } else {
        this.tabBarEl.appendChild(tabBtnEl);
      }

      const tab: TerminalTab = {
        id,
        cwd: tabCwd,
        session: entry.session,
        xterm,
        fitAddon,
        containerEl,
        disposables,
        resizeObserver,
        tabBtnEl,
        closeBtnEl,
      };

      this.tabs.push(tab);

      // Delayed refit
      setTimeout(() => {
        if (this.activeTabId === id) {
          fitAndResize(fitAddon, entry.session);
        }
      }, 200);

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.warningEl?.setText(message);
      this.statusEl?.setText("terminal reattach failed");
      new Notice(`Embedded terminal reattach failed: ${message}`);
    }
  }

  private async addTerminal(cwd: string): Promise<void> {
    if (!this.surfaceEl || !this.statusEl || !this.warningEl || !this.tabBarEl) {
      return;
    }

    const id = `tab-${++this.tabCounter}`;
    const tabCwd = cwd || this.vaultRoot;

    try {
      // Container for this tab's xterm
      const containerEl = this.surfaceEl.createDiv({ cls: "ai-terminal-tab-container" });
      containerEl.style.display = "none";

      const { xterm, fitAddon, cols, rows } = createTerminalInstance(containerEl);
      const entry = this.registry.createTerminal(id, tabCwd, this.pluginDir, cols, rows, this.activeModelConfig ?? undefined);
      const session = entry.session;

      const disposables: { dispose(): void }[] = [];

      disposables.push(
        xterm.onData((data) => { session.write(data); })
      );
      disposables.push(
        session.onData((data) => { xterm.write(data); })
      );
      disposables.push(
        session.onExit((message) => {
          if (this.activeTabId === id) {
            this.statusEl?.setText(message);
          }
          xterm.writeln(`\r\n${message}`);
        })
      );

      // Clipboard handlers (Ctrl+C/V, paste, right-click)
      const clipboardHandlers = attachClipboardHandlers(xterm, session, containerEl);
      disposables.push(clipboardHandlers);

      // Per-tab resize observer
      const resizeObserver = new ResizeObserver(() => {
        if (this.activeTabId === id) {
          fitAndResize(fitAddon, session);
        }
      });
      resizeObserver.observe(containerEl);

      // Tab button in tab bar (insert before "+" button)
      const tabBtnEl = this.tabBarEl.createDiv({ cls: "terminal-tab-btn", attr: { "data-tab-id": id } });
      const tabLabel = tabBtnEl.createSpan({ text: basename(tabCwd) });
      tabLabel.title = tabCwd;
      const closeBtnEl = tabBtnEl.createEl("button", {
        cls: "terminal-tab-close",
        attr: { type: "button" },
      });
      closeBtnEl.textContent = "×";
      closeBtnEl.title = "Close terminal";
      closeBtnEl.addEventListener("click", (e: MouseEvent) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.closeTab(id);
      });
      tabBtnEl.addEventListener("click", () => {
        this.switchToTab(id);
      });

      // Insert tab button before the "+" button
      const plusBtn = this.tabBarEl.querySelector(".ai-terminal-newtab-btn");
      if (plusBtn) {
        this.tabBarEl.insertBefore(tabBtnEl, plusBtn);
      } else {
        this.tabBarEl.appendChild(tabBtnEl);
      }

      const tab: TerminalTab = {
        id,
        cwd: tabCwd,
        session,
        xterm,
        fitAddon,
        containerEl,
        disposables,
        resizeObserver,
        tabBtnEl,
        closeBtnEl,
      };

      this.tabs.push(tab);

      // Switch to the new tab
      this.switchToTab(id);

      // Delayed refit
      setTimeout(() => {
        if (this.activeTabId === id) {
          fitAndResize(fitAddon, session);
        }
      }, 200);

    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.warningEl?.setText(message);
      this.statusEl?.setText("terminal failed to start");
      new Notice(`Embedded terminal failed: ${message}`);
    }
  }

  private switchToTab(id: string): void {
    // Hide all containers, deactivate all tab buttons
    for (const tab of this.tabs) {
      tab.containerEl.style.display = "none";
      tab.tabBtnEl.removeClass("active");
    }

    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;

    this.activeTabId = id;
    tab.containerEl.style.display = "block";
    tab.tabBtnEl.addClass("active");

    // Fit and focus
    fitAndResize(tab.fitAddon, tab.session);
    tab.xterm.focus();

    // Update workspace button tooltip
    if (this.cwdButtonEl) {
      this.cwdButtonEl.title = tab.cwd;
    }

    // Update status
    if (this.statusEl) {
      this.statusEl.setText(`${basename(tab.cwd)}`);
    }
  }

  private closeTab(id: string): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;

    const tab = this.tabs[idx];
    this.registry.dispose(id);
    this.cleanupTabDOM(tab);
    this.tabs.splice(idx, 1);

    if (this.activeTabId === id) {
      // Switch to the nearest tab, or create a fresh one
      if (this.tabs.length > 0) {
        const nextIdx = Math.min(idx, this.tabs.length - 1);
        this.switchToTab(this.tabs[nextIdx].id);
      } else {
        this.activeTabId = null;
        this.addTerminal(this.getCurrentFileDir());
      }
    }
  }

  /** Clean up DOM elements and listeners without destroying the session. */
  private cleanupTabDOM(tab: TerminalTab): void {
    tab.disposables.forEach((d) => d.dispose());
    tab.resizeObserver.disconnect();
    tab.fitAddon.dispose();
    tab.xterm.dispose();
    tab.containerEl.remove();
    tab.tabBtnEl.remove();
  }

  private openDirPicker(): void {
    const tab = this.getActiveTab();
    const currentCwd = tab?.cwd || this.vaultRoot;

    const modal = new DirSuggestModal(
      this.app,
      currentCwd,
      this.vaultRoot,
      (chosenPath: string) => {
        if (tab) {
          tab.cwd = chosenPath;
          // Update tab label
          const label = tab.tabBtnEl.querySelector("span:first-child");
          if (label) {
            label.textContent = basename(chosenPath);
            (label as HTMLElement).title = chosenPath;
          }
          // Update workspace tooltip
          if (this.cwdButtonEl) {
            this.cwdButtonEl.title = chosenPath;
          }
          // Restart session in new cwd
          this.restartTab(tab);
        } else {
          this.addTerminal(chosenPath);
        }
      }
    );
    modal.open();
  }

  private async restartTab(tab: TerminalTab): Promise<void> {
    // Tear down session & xterm, keep the container & tab button
    tab.disposables.forEach((d) => d.dispose());
    tab.disposables.length = 0;
    tab.resizeObserver.disconnect();
    tab.fitAddon.dispose();
    tab.xterm.dispose();
    tab.containerEl.empty();

    // Dispose old session via registry
    this.registry.dispose(tab.id);

    // Rebuild xterm & session in the same container
    const { xterm, fitAddon, cols, rows } = createTerminalInstance(tab.containerEl);

    // Create new session via registry
    const entry = this.registry.createTerminal(tab.id, tab.cwd, this.pluginDir, cols, rows, this.activeModelConfig ?? undefined);
    const session = entry.session;

    tab.xterm = xterm;
    tab.fitAddon = fitAddon;
    tab.session = session;

    tab.disposables.push(xterm.onData((data) => { session.write(data); }));
    tab.disposables.push(session.onData((data) => { xterm.write(data); }));
    tab.disposables.push(
      session.onExit((message) => {
        if (this.activeTabId === tab.id) {
          this.statusEl?.setText(message);
        }
        xterm.writeln(`\r\n${message}`);
      })
    );

    // Clipboard handlers (Ctrl+C/V, paste, right-click)
    const clipboardHandlers = attachClipboardHandlers(xterm, session, tab.containerEl);
    tab.disposables.push(clipboardHandlers);

    tab.resizeObserver = new ResizeObserver(() => {
      if (this.activeTabId === tab.id) {
        fitAndResize(fitAddon, session);
      }
    });
    tab.resizeObserver.observe(tab.containerEl);

    if (this.statusEl && this.activeTabId === tab.id) {
      this.statusEl.setText(basename(tab.cwd));
    }

    setTimeout(() => {
      if (this.activeTabId === tab.id) {
        fitAndResize(fitAddon, session);
      }
    }, 200);
  }

  private async switchToUIMode(): Promise<void> {
    const leaf = this.leaf;

    // Switch to UI mode view
    await leaf.setViewState({
      type: UI_MODE_VIEW_TYPE,
      active: true,
    });
  }

  // ─── Model Selector ───

  private renderModelSelector(): void {
    if (!this.tabBarEl) return;

    this.modelSelectorEl = this.tabBarEl.createEl("select", {
      cls: "ai-terminal-model-select",
    });
    this.modelSelectorEl.style.cssText = `
      padding: 2px 8px;
      font-size: 12px;
      border-radius: 4px;
      background: var(--background-secondary);
      color: var(--text-normal);
      border: 1px solid var(--background-modifier-border);
      cursor: pointer;
      max-width: 140px;
    `;

    this.refreshModelSelector();
    this.modelSelectorEl.addEventListener("change", () => {
      this.onModelSelectorChange();
    });
  }

  private refreshModelSelector(): void {
    if (!this.modelSelectorEl) return;

    // Clear existing options
    this.modelSelectorEl.empty();

    // Default option
    const defaultOpt = this.modelSelectorEl.createEl("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "默认模型";

    const models = this.modelManager.listModels();
    for (const model of models) {
      const opt = this.modelSelectorEl.createEl("option");
      opt.value = model.name;
      opt.textContent = model.name;
      if (model.name === this.activeModelConfig?.name) {
        opt.selected = true;
      }
    }

    // If no active model is set, select the default
    if (!this.activeModelConfig) {
      defaultOpt.selected = true;
    }
  }

  private onModelSelectorChange(): void {
    if (!this.modelSelectorEl) return;

    const selectedName = this.modelSelectorEl.value;
    if (!selectedName) {
      // User selected "默认模型" — clear model config
      this.activeModelConfig = null;
      this.onActiveModelChange("");
    } else {
      const config = this.modelManager.getModel(selectedName);
      if (config) {
        this.activeModelConfig = config;
        this.onActiveModelChange(selectedName);
      }
    }

    // Restart the active tab with new model config
    const activeTab = this.getActiveTab();
    if (activeTab) {
      this.restartTab(activeTab);
    }
  }
}
