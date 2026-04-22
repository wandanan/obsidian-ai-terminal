import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { FileSystemAdapter, ItemView, Notice, WorkspaceLeaf } from "obsidian";
import { basename } from "node:path";
import { buildSpawnConfig } from "./platform";
import { projectDirOf } from "./main";
import { DirSuggestModal } from "./dir-suggest-modal";
import { TerminalSession } from "./terminal-session";
import { UI_MODE_VIEW_TYPE } from "./ui-mode/UIModeView";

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

  constructor(leaf: WorkspaceLeaf, pluginDir: string, initialCwd: string) {
    super(leaf);
    this.pluginDir = pluginDir;
    this.initialCwd = initialCwd;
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

    // Workspace picker button
    this.cwdButtonEl = this.tabBarEl.createEl("button", {
      cls: "ai-terminal-cwd-btn",
      text: "workspace",
    });
    this.cwdButtonEl.title = this.vaultRoot;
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
      margin-left: auto;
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
          const file = files[i] as File & { path?: string; readonly path?: string };
          // Electron File object has path property
          const filePath = (file as unknown as Record<string, string>).path || file.path;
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
        tab.fitAddon.fit();
        const d = tab.fitAddon.proposeDimensions();
        if (d) {
          tab.session.resize(d.cols, d.rows);
        }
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

    // Open the first terminal using cwd captured before view took focus
    this.addTerminal(this.initialCwd || this.getCurrentFileDir());
  }

  async onClose(): Promise<void> {
    for (const tab of this.tabs) {
      this.disposeTab(tab);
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

      const spawnConfig = buildSpawnConfig(tabCwd);

      const xterm = new Terminal({
        cursorBlink: true,
        rightClickSelectsWord: false,
        fontFamily: "Consolas, 'Courier New', monospace",
        fontSize: 13,
        scrollback: 5000,
        theme: {
          background: "#1e1e1e",
          foreground: "#d4d4d4",
          cursor: "#d4d4d4",
          selectionBackground: "#264f78",
          black: "#000000",
          red: "#cd3131",
          green: "#0dbc79",
          yellow: "#e5e510",
          blue: "#2472c8",
          magenta: "#bc3fbc",
          cyan: "#11a8cd",
          white: "#e5e5e5",
          brightBlack: "#666666",
          brightRed: "#f14c4c",
          brightGreen: "#23d18b",
          brightYellow: "#f5f543",
          brightBlue: "#3b8eea",
          brightMagenta: "#d670d6",
          brightCyan: "#29b8db",
          brightWhite: "#ffffff",
        },
      });

      const fitAddon = new FitAddon();
      xterm.loadAddon(fitAddon);
      xterm.open(containerEl);

      const dims = fitAddon.proposeDimensions();
      const cols = dims?.cols ?? 80;
      const rows = dims?.rows ?? 24;

      const session = new TerminalSession(this.pluginDir, spawnConfig, cols, rows);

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

      // Copy: Ctrl+C with selection → copy to clipboard
      // Paste: Ctrl+V or right-click → paste from clipboard (once)
      let pasteLock = false;
      xterm.attachCustomKeyEventHandler((event: KeyboardEvent) => {
        if (event.type === "keydown") {
          // Ctrl+C copy
          if (event.ctrlKey && event.key === "c" && !event.shiftKey && xterm.hasSelection()) {
            navigator.clipboard.writeText(xterm.getSelection());
            return false;
          }
          // Ctrl+V paste — read clipboard ourselves, write once
          if (event.ctrlKey && event.key === "v" && !event.shiftKey) {
            if (pasteLock) return false;
            pasteLock = true;
            navigator.clipboard.readText().then((text) => {
              if (text) session.write(text);
              setTimeout(() => { pasteLock = false; }, 300);
            }).catch(() => { pasteLock = false; });
            return false;
          }
        }
        return true;
      });

      // Also block xterm's native paste event to prevent double paste
      xterm.element?.addEventListener("paste", (e: ClipboardEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (pasteLock) return;
        pasteLock = true;
        const text = e.clipboardData?.getData("text");
        if (text) session.write(text);
        setTimeout(() => { pasteLock = false; }, 300);
      }, true);

      // Right-click paste from clipboard
      containerEl.addEventListener("contextmenu", (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        // Ensure terminal is focused before pasting
        xterm.focus();
        navigator.clipboard.readText().then((text) => {
          if (text) {
            session.write(text);
          }
        }).catch((err) => {
          console.error("[terminal-view] clipboard read failed:", err);
        });
      });

      // Per-tab resize observer
      const resizeObserver = new ResizeObserver(() => {
        if (this.activeTabId === id) {
          fitAddon.fit();
          const d = fitAddon.proposeDimensions();
          if (d) {
            session.resize(d.cols, d.rows);
          }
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
      closeBtnEl.textContent = "\u00d7";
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
          fitAddon.fit();
          const d = fitAddon.proposeDimensions();
          if (d) {
            session.resize(d.cols, d.rows);
          }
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
    tab.fitAddon.fit();
    const d = tab.fitAddon.proposeDimensions();
    if (d) {
      tab.session.resize(d.cols, d.rows);
    }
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
    this.disposeTab(tab);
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

  private disposeTab(tab: TerminalTab): void {
    tab.disposables.forEach((d) => d.dispose());
    tab.resizeObserver.disconnect();
    tab.session.dispose();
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
            label.title = chosenPath;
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
    tab.session.dispose();
    tab.fitAddon.dispose();
    tab.xterm.dispose();
    tab.containerEl.empty();

    // Rebuild session & xterm in the same container
    const spawnConfig = buildSpawnConfig(tab.cwd);

    const xterm = new Terminal({
      cursorBlink: true,
      fontFamily: "Consolas, 'Courier New', monospace",
      fontSize: 13,
      scrollback: 5000,
      theme: {
        background: "#1e1e1e",
        foreground: "#d4d4d4",
        cursor: "#d4d4d4",
        selectionBackground: "#264f78",
        black: "#000000",
        red: "#cd3131",
        green: "#0dbc79",
        yellow: "#e5e510",
        blue: "#2472c8",
        magenta: "#bc3fbc",
        cyan: "#11a8cd",
        white: "#e5e5e5",
        brightBlack: "#666666",
        brightRed: "#f14c4c",
        brightGreen: "#23d18b",
        brightYellow: "#f5f543",
        brightBlue: "#3b8eea",
        brightMagenta: "#d670d6",
        brightCyan: "#29b8db",
        brightWhite: "#ffffff",
      },
    });

    const fitAddon = new FitAddon();
    xterm.loadAddon(fitAddon);
    xterm.open(tab.containerEl);
    fitAddon.fit();
    xterm.focus();

    const dims = fitAddon.proposeDimensions();
    const cols = dims?.cols ?? 80;
    const rows = dims?.rows ?? 24;

    const session = new TerminalSession(this.pluginDir, spawnConfig, cols, rows);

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

    let restartPasteLock = false;
    xterm.attachCustomKeyEventHandler((event: KeyboardEvent) => {
      if (event.type === "keydown") {
        // Ctrl+C copy
        if (event.ctrlKey && event.key === "c" && !event.shiftKey && xterm.hasSelection()) {
          navigator.clipboard.writeText(xterm.getSelection());
          return false;
        }
        // Ctrl+V paste
        if (event.ctrlKey && event.key === "v" && !event.shiftKey) {
          if (restartPasteLock) return false;
          restartPasteLock = true;
          navigator.clipboard.readText().then((text) => {
            if (text) session.write(text);
            setTimeout(() => { restartPasteLock = false; }, 300);
          }).catch(() => { restartPasteLock = false; });
          return false;
        }
      }
      return true;
    });

    // Also block xterm's native paste event to prevent double paste
    xterm.element?.addEventListener("paste", (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (restartPasteLock) return;
      restartPasteLock = true;
      const text = e.clipboardData?.getData("text");
      if (text) session.write(text);
      setTimeout(() => { restartPasteLock = false; }, 300);
    }, true);

    // Right-click paste from clipboard
    tab.containerEl.addEventListener("contextmenu", (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      xterm.focus();
      navigator.clipboard.readText().then((text) => {
        if (text) {
          session.write(text);
        }
      }).catch((err) => {
        console.error("[terminal-view] clipboard read failed:", err);
      });
    });

    tab.resizeObserver = new ResizeObserver(() => {
      if (this.activeTabId === tab.id) {
        fitAddon.fit();
        const d = fitAddon.proposeDimensions();
        if (d) session.resize(d.cols, d.rows);
      }
    });
    tab.resizeObserver.observe(tab.containerEl);

    if (this.statusEl && this.activeTabId === tab.id) {
      this.statusEl.setText(basename(tab.cwd));
    }

    setTimeout(() => {
      if (this.activeTabId === tab.id) {
        fitAddon.fit();
        const d = fitAddon.proposeDimensions();
        if (d) session.resize(d.cols, d.rows);
      }
    }, 200);
  }

  private async switchToUIMode(): Promise<void> {
    // Get current active tab's info before switching
    const activeTab = this.getActiveTab();
    const currentCwd = activeTab?.cwd || this.vaultRoot || this.initialCwd;

    // Close this terminal view
    const leaf = this.leaf;

    // Switch to UI mode view
    await leaf.setViewState({
      type: UI_MODE_VIEW_TYPE,
      active: true,
      // Pass context through state
      state: {
        initialCwd: currentCwd,
      }
    });
  }
}
