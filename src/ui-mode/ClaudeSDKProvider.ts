// ClaudeSDKProvider.ts — Agent SDK 封装层
// Runs @anthropic-ai/claude-agent-sdk query() in a forked child process so
// the SDK's synchronous work (child_process I/O, JSON parsing of large tool
// results) never blocks the main thread.
//
// Communication: parent → child (user messages, approvals, kill)
//                child → parent (SDK messages, permission requests, exit)

import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import type {
  SystemInitEvent,
  StreamEvent,
  AssistantEvent,
  ResultEvent,
  ToolResultEvent,
  DeniedToolCall,
  ClaudeStreamCallbacks,
  ContextUsage,
} from "./claude-types";
import type { ModelConfig } from "./models/ModelManager";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

export class ClaudeSDKProvider {
  private child: ChildProcess | null = null;
  private callbacks: ClaudeStreamCallbacks | null;
  private isRunning = false;
  private _cwd: string;
  private _pluginDir: string;
  private _sessionId: string | null = null;
  private _permissionMode: "manual" | "auto";
  private _modelConfig?: ModelConfig;

  private _enabledSkills: string[] = [];
  private _systemRules = "";

  private pendingApproval: {
    resolve: (result: { behavior: "allow"; updatedInput?: Record<string, unknown> } | { behavior: "deny"; message: string }) => void;
    toolInfo: DeniedToolCall;
  } | null = null;

  // Message queue (worker → consumer)
  private _pendingMessages: SDKMessage[] = [];
  private _consumerRafId = 0;

  constructor(cwd: string, pluginDir: string, callbacks: ClaudeStreamCallbacks, permissionMode: "manual" | "auto" = "auto", modelConfig?: ModelConfig) {
    this._cwd = cwd;
    this._pluginDir = pluginDir;
    this.callbacks = callbacks;
    this._permissionMode = permissionMode;
    this._modelConfig = modelConfig;
  }

  get cwd(): string { return this._cwd; }
  get activeSessionId(): string | null { return this._sessionId; }
  get running(): boolean { return this.isRunning; }
  get modelConfig(): ModelConfig | undefined { return this._modelConfig; }

  setEnabledSkills(skills: string[]): void {
    this._enabledSkills = skills;
    if (this.isRunning) {
      console.log("[sdk-provider] killing worker for skills update");
      this.kill();
    }
  }

  setSystemRules(rules: string): void {
    if (this._systemRules === rules) return;
    this._systemRules = rules;
    console.log("[sdk-provider] systemRules updated, killing worker for immediate effect");
    if (this.isRunning) this.kill();
  }

  updateModelConfig(config: ModelConfig): void {
    const oldModel = this._modelConfig?.ANTHROPIC_MODEL || "(none)";
    const modelChanged = oldModel !== config.ANTHROPIC_MODEL;
    this._modelConfig = config;
    if (this.isRunning) {
      console.log("[sdk-provider] killing worker for model switch");
      this.kill();
    }
    if (modelChanged) {
      console.log(`[sdk-provider] model changed, will resume session ${this._sessionId}`);
    }
  }

  // ─── Public API ───

  start(initialPrompt?: string, resumeSessionId?: string): void {
    if (this.child) this.kill();

    console.log("[sdk-provider] starting child process, cwd:", this._cwd,
      resumeSessionId ? `resume: ${resumeSessionId}` : "fresh");
    console.log("[sdk-provider] model =", this._modelConfig?.ANTHROPIC_MODEL || "(none)");

    this._startMessageConsumer();

    const workerPath = path.join(this._pluginDir, "sdk-worker.js");
    console.log("[sdk-provider] child path:", workerPath);

    try {
      // Use spawn("node", ...) instead of fork() because fork() resolves
      // process.execPath to electron.exe in Electron's renderer, and
      // ELECTRON_RUN_AS_NODE=1 is unreliable on some platforms. The pty-bridge
      // in this project already uses spawn("node", ...) successfully.
      this.child = spawn("node", [workerPath], {
        cwd: this._pluginDir,
        stdio: ["pipe", "pipe", "pipe", "ipc"],
        env: { ...process.env },
      });
    } catch (err: any) {
      console.error("[sdk-provider] failed to fork child:", err.message);
      this.callbacks?.onError?.(err.message);
      return;
    }

    // Log child stderr for crash diagnostics
    if (this.child.stderr) {
      this.child.stderr.setEncoding("utf8");
      this.child.stderr.on("data", (chunk: string) => {
        console.log("[sdk-provider] child stderr:", chunk.trim());
      });
    }

    const self = this;

    this.child.on("message", (msg: any) => {
      switch (msg.type) {
        case "message": {
          self._pendingMessages.push(msg.msg as SDKMessage);
          break;
        }
        case "permission": {
          if (!self.callbacks) break;
          const tool = msg.tool as DeniedToolCall;
          self.callbacks.onPermissionDenied?.([tool]);
          self.pendingApproval = {
            toolInfo: tool,
            resolve: (result) => {
              if (result.behavior === "allow") {
                self.child!.send({ type: "approve", toolUseID: tool.toolUseId });
              } else {
                self.child!.send({ type: "deny", toolUseID: tool.toolUseId, message: result.message || "Denied" });
              }
            },
          };
          break;
        }
        case "exit": {
          console.log("[sdk-provider] child exit, code:", msg.code);
          self.isRunning = false;
          // Don't kill here — the child is already exiting. Calling kill()
          // could destroy a new child that sendMessage already started.
          self.child = null;
          self._drainRemainingAndExit();
          break;
        }
        case "error": {
          console.error("[sdk-provider] child error:", msg.message);
          self.callbacks?.onError?.(msg.message);
          self.isRunning = false;
          self.child = null;
          self._drainRemainingAndExit();
          break;
        }
        default: {
          console.log("[sdk-provider] child msg:", JSON.stringify(msg).substring(0, 200));
          break;
        }
      }
    });

    this.child.on("error", (err: Error) => {
      console.error("[sdk-provider] child error event:", err.message);
      self.callbacks?.onError?.(err.message);
      self.isRunning = false;
      self.child?.kill();
      self.child = null;
    });

    this.child.on("exit", (code: number) => {
      console.log("[sdk-provider] child process exit:", code);
      if (self.isRunning) {
        self.isRunning = false;
        self.child = null;
        self._drainRemainingAndExit();
      }
    });

    const execPath = this.findNativeBinary();
    if (execPath) console.log("[sdk-provider] native binary:", execPath);

    const options: Record<string, unknown> = {
      cwd: this._cwd,
      env: this.buildEnv(),
      model: this._modelConfig?.ANTHROPIC_MODEL,
      skills: this._enabledSkills,
      systemPrompt: this._systemRules || undefined,
      permissionMode: this._permissionMode === "auto" ? "bypassPermissions" : undefined,
      pathToClaudeCodeExecutable: execPath,
    };

    this.child.send({
      type: "start",
      options,
      initialPrompt,
      resumeSessionId: resumeSessionId || this._sessionId || undefined,
    });

    this.isRunning = true;
  }

  sendMessage(content: string): void {
    if (!this.child || !this.isRunning) {
      console.log(`[sdk-provider] sendMessage: restarting (resume=${this._sessionId || 'fresh'})`);
      this.start(content, this._sessionId || undefined);
      return;
    }
    console.log("[sdk-provider] → worker message:", content.substring(0, 50));
    this.child.send({ type: "message", content });
  }

  resumeSession(sessionId: string): void {
    this.start(undefined, sessionId);
  }

  compact(): void {
    if (!this.child || !this.isRunning) return;
    this.child.send({ type: "message", content: "/compact" });
  }

  async getContextUsage(): Promise<ContextUsage | null> {
    return null; // Worker mode: RPC not yet implemented
  }

  kill(): void {
    if (this.child) {
      this.child.send({ type: "kill" });
      this.child.kill();
      this.child = null;
    }
    this.isRunning = false;
    this._stopMessageConsumer();
    this._pendingMessages.length = 0;
  }

  setSessionId(sessionId: string): void {
    this._sessionId = sessionId;
  }

  reset(): void {
    this.kill();
    this._sessionId = null;
  }

  dispose(): void {
    this.kill();
  }

  detach(): void {
    if (this.pendingApproval) {
      this.pendingApproval.resolve({ behavior: "deny", message: "Session detached" });
      this.pendingApproval = null;
    }
    this.callbacks = null;
  }

  reattach(callbacks: ClaudeStreamCallbacks): void {
    this.callbacks = callbacks;
  }

  // ─── Permission Resolution ───

  resolvePermission(allow: boolean, updatedInput?: Record<string, unknown>): void {
    if (!this.pendingApproval) {
      console.warn("[sdk-provider] resolvePermission called but no pending approval");
      return;
    }
    if (allow) {
      this.pendingApproval.resolve({ behavior: "allow", updatedInput });
    } else {
      this.pendingApproval.resolve({ behavior: "deny", message: "用户拒绝了此操作" });
    }
    this.pendingApproval = null;
  }

  hasPendingApproval(): boolean {
    return this.pendingApproval !== null;
  }

  // ─── Consumer (rAF-based, same as before) ───

  private _startMessageConsumer(): void {
    const consume = () => {
      const deadline = performance.now() + 6;
      while (this._pendingMessages.length > 0) {
        if (performance.now() > deadline) {
          this._consumerRafId = requestAnimationFrame(consume);
          return;
        }
        const msg = this._pendingMessages.shift()!;
        try {
          this.dispatchMessage(msg);
        } catch (err) {
          console.error("[sdk-provider] dispatch error:", err);
        }
      }
      if (this.isRunning) {
        this._consumerRafId = requestAnimationFrame(consume);
      }
    };
    this._consumerRafId = requestAnimationFrame(consume);
  }

  private _drainRemainingAndExit(): void {
    this._stopMessageConsumer();
    const drain = () => {
      const deadline = performance.now() + 6;
      while (this._pendingMessages.length > 0) {
        if (performance.now() > deadline) {
          requestAnimationFrame(drain);
          return;
        }
        const msg = this._pendingMessages.shift()!;
        try { this.dispatchMessage(msg); } catch { /* ignore */ }
      }
      this.callbacks?.onExit?.(0);
    };
    requestAnimationFrame(drain);
  }

  private _stopMessageConsumer(): void {
    if (this._consumerRafId) {
      cancelAnimationFrame(this._consumerRafId);
      this._consumerRafId = 0;
    }
  }

  // ─── Message dispatch (same mapping as before, called from consumer rAF) ───

  private dispatchMessage(msg: SDKMessage): void {
    if (!this.callbacks) return;
    switch (msg.type) {
      case "system": {
        if (msg.subtype === "init") {
          this._sessionId = msg.session_id;
          this.callbacks.onInit?.({
            type: "system", subtype: "init", session_id: msg.session_id,
            tools: msg.tools, model: msg.model,
            slash_commands: (msg as any).slash_commands ?? [],
            skills: (msg as any).skills ?? [],
          });
        } else if (msg.subtype === "compact_boundary") {
          this.callbacks.onCompactBoundary?.(msg as any);
        } else if (msg.subtype === "status") {
          this.callbacks.onStatus?.(msg as any);
        }
        break;
      }
      case "stream_event": {
        this.callbacks.onStreamEvent?.({
          type: "stream_event",
          event: msg.event as StreamEvent["event"],
          session_id: msg.session_id,
          parent_tool_use_id: msg.parent_tool_use_id,
        });
        break;
      }
      case "assistant": {
        this.callbacks.onAssistant?.({
          type: "assistant",
          message: msg.message as unknown as AssistantEvent["message"],
          session_id: msg.session_id,
        });
        break;
      }
      case "user": {
        this.callbacks.onToolResult?.({
          type: "user",
          message: msg.message as ToolResultEvent["message"],
          session_id: msg.session_id ?? "",
          parent_tool_use_id: msg.parent_tool_use_id ?? null,
        });
        break;
      }
      case "result": {
        this.callbacks.onResult?.({
          type: "result", subtype: msg.subtype,
          is_error: msg.is_error, duration_ms: msg.duration_ms,
          num_turns: msg.num_turns, session_id: msg.session_id,
          total_cost_usd: msg.total_cost_usd,
          usage: msg.usage as ResultEvent["usage"],
        });
        break;
      }
    }
  }

  // ─── Helpers ───

  private buildEnv(): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) env[k] = v;
    }
    // Strip ELECTRON_RUN_AS_NODE — it leaks from the Electron renderer and
    // would cause the claude binary (which may use Electron-style packaging)
    // to exit immediately if inherited.
    delete env.ELECTRON_RUN_AS_NODE;
    env.LANG = env.LANG || "en_US.UTF-8";
    env.LC_ALL = env.LC_ALL || "en_US.UTF-8";
    env.LC_CTYPE = env.LC_CTYPE || "en_US.UTF-8";
    if (this._modelConfig) {
      env.ANTHROPIC_AUTH_TOKEN = this._modelConfig.ANTHROPIC_AUTH_TOKEN;
      env.ANTHROPIC_BASE_URL = this._modelConfig.ANTHROPIC_BASE_URL;
      env.ANTHROPIC_MODEL = this._modelConfig.ANTHROPIC_MODEL;
    }
    return env;
  }

  private findNativeBinary(): string | undefined {
    const platform = `${process.platform}-${process.arch}`;
    const pkgName = `@anthropic-ai/claude-agent-sdk-${platform}`;
    const binaryName = process.platform === "win32" ? "claude.exe" : "claude";

    const fs = require("fs");
    const candidates: string[] = [];

    candidates.push(path.join(this._pluginDir, "node_modules", pkgName, binaryName));
    try {
      const vaultPath = path.resolve(this._pluginDir, "..", "..");
      candidates.push(path.join(vaultPath, "node_modules", pkgName, binaryName));
      candidates.push(path.join(path.resolve(vaultPath, ".."), "node_modules", pkgName, binaryName));
    } catch { /* ignore */ }
    if (typeof require.resolve === "function") {
      try {
        const pkgJsonPath = require.resolve(`${pkgName}/package.json`);
        candidates.push(path.join(path.dirname(pkgJsonPath), binaryName));
      } catch { /* ignore */ }
    }
    if (typeof module !== "undefined" && Array.isArray(module.paths)) {
      for (const modPath of module.paths) {
        candidates.push(path.join(modPath, pkgName, binaryName));
      }
    }

    const seen = new Set<string>();
    for (const p of candidates) {
      const normalized = path.normalize(p);
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      if (fs.existsSync(normalized)) return normalized;
    }
    return undefined;
  }
}
