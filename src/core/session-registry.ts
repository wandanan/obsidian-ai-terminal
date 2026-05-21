import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { TerminalSession } from "../terminal/terminal-session";
import { ClaudeSDKProvider } from "../ui-mode/ClaudeSDKProvider";
import type { ClaudeStreamCallbacks } from "../ui-mode/claude-types";
import { ModelManager, type ModelConfig } from "../ui-mode/models/ModelManager";
import type { TerminalSpawnConfig } from "./types";

// ── Public Types ──

export interface TerminalSessionEntry {
  id: string;
  type: "terminal";
  cwd: string;
  session: TerminalSession;
  createdAt: number;
  lastActivityAt: number;
}

export interface UISessionEntry {
  id: string;
  type: "ui";
  cwd: string;
  client: ClaudeSDKProvider;
  sessionId: string | null;
  createdAt: number;
  lastActivityAt: number;
}

export type SessionEntry = TerminalSessionEntry | UISessionEntry;

export interface SessionMeta {
  id: string;
  type: "terminal" | "ui";
  cwd: string;
  sessionId: string | null;
  createdAt: number;
  lastActivityAt: number;
  title: string;
}

// ── SessionRegistry ──

export class SessionRegistry {
  private static instance: SessionRegistry;

  private readonly terminalSessions = new Map<string, TerminalSessionEntry>();
  private readonly uiSessions = new Map<string, UISessionEntry>();
  private restoredMetas: SessionMeta[] = [];
  private readonly detachedIds = new Set<string>();
  private maxSessions = 10;

  private lastActiveTerminalId: string | null = null;
  private lastActiveUIId: string | null = null;

  /** 外部回调：cwd 使用时通知监听者 */
  onCwdChange: ((cwd: string) => void) | null = null;
  /** 外部回调：session 增删时通知插件持久化 */
  onChange: (() => void) | null = null;
  /** 最近 cwd 历史（插件写入，共 3 个） */
  recentCwds: string[] = [];

  private constructor() {}

  static getInstance(): SessionRegistry {
    if (!SessionRegistry.instance) {
      SessionRegistry.instance = new SessionRegistry();
    }
    return SessionRegistry.instance;
  }

  // ── Factory Methods ──

  createTerminal(
    id: string,
    cwd: string,
    pluginDir: string,
    cols: number,
    rows: number,
    modelConfig?: ModelConfig
  ): TerminalSessionEntry {
    this.evictIfNeeded("terminal");

    const isWin = process.platform === "win32";
    const env: Record<string, string | undefined> = {
      LANG: "en_US.UTF-8",
      LC_ALL: "en_US.UTF-8",
      LC_CTYPE: "en_US.UTF-8",
      ...process.env as Record<string, string | undefined>,
    };

    // cc_start 方式：合并 settings + 注入 env vars + shell wrapper
    let psCommand = "chcp 65001 > $null; $OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new()";
    let bashArgs = ["--login"];

    if (modelConfig) {
      const homeDir = process.env.HOME || process.env.USERPROFILE || '';
      const modelManager = new ModelManager(homeDir);

      // 1. 注入模型配置的环境变量（env var 优先级最高）
      const modelEnv = modelManager.getModelEnvVars(modelConfig);
      for (const [key, value] of Object.entries(modelEnv)) {
        if (value !== undefined && value !== '') {
          env[key] = value;
        }
      }

      // 2. 创建合并 settings 临时文件（cc_start create_merged_settings）
      const merged = modelManager.createMergedSettings(modelConfig);
      if (merged) {
        // 3. Shell wrapper：claude 命令自动使用合并的 settings
        if (isWin) {
          psCommand += "; " + merged.psClaudeWrapper;
        } else {
          // Bash: 写临时 rcfile，先 source 系统 bashrc 再注入 wrapper
          const rcFile = path.join(os.tmpdir(), `cc-bashrc-${id}`);
          const rcContent = [
            `[ -f ~/.bashrc ] && . ~/.bashrc`,
            `[ -f /etc/bash.bashrc ] && . /etc/bash.bashrc`,
            merged.bashClaudeWrapper,
            `echo "[AI Terminal] 已激活模型: ${modelConfig.name} (${modelConfig.ANTHROPIC_MODEL})"`,
          ].join("\n");
          fs.writeFileSync(rcFile, rcContent, "utf-8");
          bashArgs = ["--rcfile", rcFile, "-i"];
        }
      }
    }

    const shellArgs = isWin
      ? ["-NoExit", "-Command", psCommand]
      : bashArgs;
    const spawnConfig: TerminalSpawnConfig = {
      shellPath: isWin ? "powershell.exe" : "/bin/bash",
      shellArgs,
      cwd,
      env,
    };

    const session = new TerminalSession(pluginDir, spawnConfig, cols, rows);

    const entry: TerminalSessionEntry = {
      id,
      type: "terminal",
      cwd,
      session,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
    };

    this.terminalSessions.set(id, entry);
    this.detachedIds.delete(id);
    this.lastActiveTerminalId = id;
    this.onCwdChange?.(cwd);

    return entry;
  }

  createUI(
    id: string,
    cwd: string,
    pluginDir: string,
    callbacks: ClaudeStreamCallbacks,
    permissionMode: 'manual' | 'auto' = 'auto',
    modelConfig?: ModelConfig,
    enabledSkills?: string[]
  ): UISessionEntry {
    this.evictIfNeeded("ui");

    const client = new ClaudeSDKProvider(cwd, pluginDir, callbacks, permissionMode, modelConfig);
    if (enabledSkills && enabledSkills.length > 0) {
      client.setEnabledSkills(enabledSkills);
    }

    const entry: UISessionEntry = {
      id,
      type: "ui",
      cwd,
      client,
      sessionId: null,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
    };

    this.uiSessions.set(id, entry);
    this.detachedIds.delete(id);
    this.lastActiveUIId = id;
    this.onCwdChange?.(cwd);
    this.onChange?.();

    return entry;
  }

  // ── Lifecycle ──

  /** Release session without destroying it — called when View closes. */
  detach(id: string): void {
    const entry = this.getEntry(id);
    if (!entry) return;

    entry.lastActivityAt = Date.now();
    this.detachedIds.add(id);

    if (entry.type === "terminal") {
      this.lastActiveTerminalId = id;
    } else {
      this.lastActiveUIId = id;
    }
    this.onChange?.();
  }

  /** Get a registered entry by id (returns undefined if not found). */
  getEntry<T extends SessionEntry = SessionEntry>(
    id: string
  ): T | undefined {
    return (this.terminalSessions.get(id) ??
      this.uiSessions.get(id)) as T | undefined;
  }

  /** Destroy a session and remove it from the registry. */
  dispose(id: string): void {
    const entry = this.getEntry(id);
    if (!entry) return;

    if (entry.type === "terminal") {
      entry.session.dispose();
      this.terminalSessions.delete(id);
    } else {
      entry.client.dispose();
      this.uiSessions.delete(id);
    }

    this.detachedIds.delete(id);
    this.restoredMetas = this.restoredMetas.filter(m => m.id !== id);

    if (this.lastActiveTerminalId === id) {
      this.lastActiveTerminalId = null;
    }
    if (this.lastActiveUIId === id) {
      this.lastActiveUIId = null;
    }
    this.onChange?.();
  }

  /** Destroy all sessions and clear the registry. */
  disposeAll(): void {
    for (const id of this.terminalSessions.keys()) {
      this.terminalSessions.get(id)!.session.dispose();
    }
    for (const id of this.uiSessions.keys()) {
      this.uiSessions.get(id)!.client.dispose();
    }

    this.terminalSessions.clear();
    this.uiSessions.clear();
    this.detachedIds.clear();
    this.restoredMetas = [];
    this.lastActiveTerminalId = null;
    this.lastActiveUIId = null;
  }

  // ── Query ──

  /**
   * List all active sessions (and restored metadata) as SessionMeta.
   * Optionally filter by session type.
   */
  list(type?: "terminal" | "ui"): SessionMeta[] {
    const result: SessionMeta[] = [];

    if (!type || type === "terminal") {
      for (const entry of this.terminalSessions.values()) {
        result.push(this.toMeta(entry));
      }
    }

    if (!type || type === "ui") {
      for (const entry of this.uiSessions.values()) {
        result.push(this.toMeta(entry));
      }
    }

    // Append restored metadata entries that do not overlap with active ones
    const activeIds = new Set(result.map((m) => m.id));
    for (const meta of this.restoredMetas) {
      if (activeIds.has(meta.id)) continue;
      if (!type || meta.type === type) {
        activeIds.add(meta.id);
        result.push(meta);
      }
    }

    return result;
  }

  /** Get the last active entry id for a given type. */
  getLastActiveEntryId(type: "terminal" | "ui"): string | null {
    return type === "terminal"
      ? this.lastActiveTerminalId
      : this.lastActiveUIId;
  }

  // ── Persistence ──

  /** Keep persisted UI metadata in sync with the SDK session id. */
  updateUISessionId(id: string, sessionId: string): void {
    const entry = this.uiSessions.get(id);
    if (!entry) return;

    entry.sessionId = sessionId;
    entry.lastActivityAt = Date.now();
    this.lastActiveUIId = id;
    this.onChange?.();
  }

  /** Export serializable metadata list (for writing to data.json). */
  exportMetaList(): SessionMeta[] {
    return this.list();
  }

  /** Restore metadata from persistent storage. Entries will have no session instances. */
  importMetaList(meta: SessionMeta[]): void {
    const seen = new Set<string>();
    this.restoredMetas = [];
    for (const m of meta) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        this.restoredMetas.push(m);
      }
    }
  }

  /** Clear restored metas after onOpen() has consumed them into active sessions. */
  clearRestoredMetas(): void {
    this.restoredMetas = [];
  }

  /** Set the maximum number of concurrent sessions per type. */
  setMaxSessions(max: number): void {
    this.maxSessions = max;
  }

  // ── Private ──

  private toMeta(entry: SessionEntry): SessionMeta {
    const title = entry.cwd.split(/[/\\]/).filter(Boolean).pop() || entry.id;
    return {
      id: entry.id,
      type: entry.type,
      cwd: entry.cwd,
      sessionId: entry.type === "ui" ? entry.sessionId : null,
      createdAt: entry.createdAt,
      lastActivityAt: entry.lastActivityAt,
      title,
    };
  }

  /**
   * If the number of sessions of the given type has reached the limit,
   * dispose the oldest detached session to make room.
   * If no detached sessions exist, the limit is temporarily relaxed.
   */
  private evictIfNeeded(type: "terminal" | "ui"): void {
    const map =
      type === "terminal" ? this.terminalSessions : this.uiSessions;
    if (map.size < this.maxSessions) return;

    let oldestId: string | null = null;
    let oldestCreatedAt = Infinity;

    for (const [id, entry] of map) {
      if (this.detachedIds.has(id) && entry.createdAt < oldestCreatedAt) {
        oldestId = id;
        oldestCreatedAt = entry.createdAt;
      }
    }

    if (oldestId !== null) {
      this.dispose(oldestId);
    }
    // If no detached entries exist, the limit is temporarily relaxed.
  }
}
