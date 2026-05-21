// ClaudeSDKProvider.ts — Agent SDK 封装层
// 将 @anthropic-ai/claude-agent-sdk 的 query() API 映射到与 ClaudeStreamClient
// 兼容的回调接口，减少 UIModeView 的改动。
//
// 多轮对话采用 SDK 原生 AsyncIterable 模式：
// query({ prompt: AsyncIterable<SDKUserMessage> }) — 一个永不结束的消息流，
// 消除 start→end→resume→start 循环中的竞态条件。

import {
  query,
  listSessions,
  getSessionMessages,
  type Query,
  type Options,
  type SDKMessage,
  type SDKUserMessage,
  type CanUseTool,
  type PermissionResult,
} from "@anthropic-ai/claude-agent-sdk";
import path from "node:path";
import type {
  SystemInitEvent,
  StreamEvent,
  AssistantEvent,
  ResultEvent,
  ToolResultEvent,
  DeniedToolCall,
  ClaudeStreamCallbacks,
} from "./claude-types";
import type { ModelConfig } from "./models/ModelManager";

export class ClaudeSDKProvider {
  private queryHandle: Query | null = null;
  private callbacks: ClaudeStreamCallbacks | null;
  private isRunning = false;
  private _cwd: string;
  private _pluginDir: string;
  private _sessionId: string | null = null;
  private _permissionMode: 'manual' | 'auto';
  private _modelConfig?: ModelConfig;

  // Enabled skills for this session
  private _enabledSkills: string[] = [];
  // Custom system rules
  private _systemRules = "";

  // AsyncIterable 消息队列 — SDK 原生多轮模式
  private _messageQueue: SDKUserMessage[] = [];
  private _messageResolver: (() => void) | null = null;
  private _aborted = false;

  // 权限审批等待队列
  private pendingApproval: {
    resolve: (result: PermissionResult) => void;
    toolInfo: DeniedToolCall;
  } | null = null;

  /** Build UTF-8-aware env vars for the SDK subprocess. */
  private buildEnv(): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) env[k] = v;
    }
    env.LANG = env.LANG || "en_US.UTF-8";
    env.LC_ALL = env.LC_ALL || "en_US.UTF-8";
    env.LC_CTYPE = env.LC_CTYPE || "en_US.UTF-8";

    // 注入模型配置的环境变量
    if (this._modelConfig) {
      env.ANTHROPIC_AUTH_TOKEN = this._modelConfig.ANTHROPIC_AUTH_TOKEN;
      env.ANTHROPIC_BASE_URL = this._modelConfig.ANTHROPIC_BASE_URL;
      env.ANTHROPIC_MODEL = this._modelConfig.ANTHROPIC_MODEL;
      if (this._modelConfig.ANTHROPIC_DEFAULT_OPUS_MODEL) env.ANTHROPIC_DEFAULT_OPUS_MODEL = this._modelConfig.ANTHROPIC_DEFAULT_OPUS_MODEL;
      if (this._modelConfig.ANTHROPIC_DEFAULT_SONNET_MODEL) env.ANTHROPIC_DEFAULT_SONNET_MODEL = this._modelConfig.ANTHROPIC_DEFAULT_SONNET_MODEL;
      if (this._modelConfig.ANTHROPIC_DEFAULT_HAIKU_MODEL) env.ANTHROPIC_DEFAULT_HAIKU_MODEL = this._modelConfig.ANTHROPIC_DEFAULT_HAIKU_MODEL;
      if (this._modelConfig.CLAUDE_CODE_SUBAGENT_MODEL) env.CLAUDE_CODE_SUBAGENT_MODEL = this._modelConfig.CLAUDE_CODE_SUBAGENT_MODEL;
      if (this._modelConfig.CLAUDE_CODE_EFFORT_LEVEL) env.CLAUDE_CODE_EFFORT_LEVEL = this._modelConfig.CLAUDE_CODE_EFFORT_LEVEL;
      if (this._modelConfig.CLAUDE_CODE_AUTO_COMPACT_WINDOW) env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = this._modelConfig.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
      if (this._modelConfig.SUBAGENT_AUTH_TOKEN) env.SUBAGENT_AUTH_TOKEN = this._modelConfig.SUBAGENT_AUTH_TOKEN;
      if (this._modelConfig.SUBAGENT_BASE_URL) env.SUBAGENT_BASE_URL = this._modelConfig.SUBAGENT_BASE_URL;
    }

    return env;
  }

  constructor(cwd: string, pluginDir: string, callbacks: ClaudeStreamCallbacks, permissionMode: 'manual' | 'auto' = 'auto', modelConfig?: ModelConfig) {
    this._cwd = cwd;
    this._pluginDir = pluginDir;
    this.callbacks = callbacks;
    this._permissionMode = permissionMode;
    this._modelConfig = modelConfig;
  }

  get cwd(): string {
    return this._cwd;
  }

  get activeSessionId(): string | null {
    return this._sessionId;
  }

  get running(): boolean {
    return this.isRunning;
  }

  get modelConfig(): ModelConfig | undefined {
    return this._modelConfig;
  }

  /** 设置当前会话可用的技能列表（对应 SDK options.skills）。kill 查询使下次 start() 生效 */
  setEnabledSkills(skills: string[]): void {
    this._enabledSkills = skills;
    if (this.isRunning) {
      console.log("[sdk-provider] killing query for skills update:", skills);
      this.kill();
    }
  }

  /** 设置自定义系统规则（对应 SDK options.systemPrompt）。kill 查询使下次 start() 生效 */
  setSystemRules(rules: string): void {
    if (this._systemRules === rules) return;
    this._systemRules = rules;
    console.log("[sdk-provider] systemRules updated, killing query for immediate effect");
    if (this.isRunning) {
      this.kill();
    }
  }

  /** 运行时更新模型配置。kill 当前查询后通过 resume 保留上下文。 */
  updateModelConfig(config: ModelConfig): void {
    const oldModel = this._modelConfig?.ANTHROPIC_MODEL || '(none)';
    const oldUrl = this._modelConfig?.ANTHROPIC_BASE_URL || '(none)';
    const modelChanged = oldModel !== config.ANTHROPIC_MODEL
      || oldUrl !== config.ANTHROPIC_BASE_URL;
    console.log(`[sdk-provider] updateModelConfig: ${oldModel} → ${config.ANTHROPIC_MODEL}, changed=${modelChanged}, isRunning=${this.isRunning}, sessionId=${this._sessionId}`);
    this._modelConfig = config;
    if (this.isRunning) {
      console.log("[sdk-provider] killing running query for model switch");
      this.kill();
    }
    // 保留 _sessionId：kill 后下次 start() resume 同一会话，
    // 新 options.env/model 会生效（与旧 AsyncIterable 不同，新 query 重新创建）
    if (modelChanged) {
      console.log(`[sdk-provider] model changed, will resume session ${this._sessionId} with new model on next message`);
    }
  }

  // ─── Public API ───

  /**
   * 启动会话。用 AsyncIterable 作为 prompt，query 持续运行等待消息，
   * 不因单次 response 结束而终止。SDK 原生多轮模式。
   *
   * @param initialPrompt  首条消息（可选；不传则等待 sendMessage() 推送）
   * @param resumeSessionId 要恢复的 session ID（可选）
   */
  start(initialPrompt?: string, resumeSessionId?: string): void {
    if (this.queryHandle) {
      this.kill();
    }
    this._aborted = false;
    this._messageQueue = [];

    console.log("[sdk-provider] starting query, cwd:", this._cwd,
      resumeSessionId ? `resume: ${resumeSessionId}` : "fresh");
    console.log("[sdk-provider] model =", this._modelConfig?.ANTHROPIC_MODEL || "(none)");
    console.log("[sdk-provider] baseUrl =", this._modelConfig?.ANTHROPIC_BASE_URL || "(none)");
    console.log("[sdk-provider] token prefix =", (this._modelConfig?.ANTHROPIC_AUTH_TOKEN || "").substring(0, 8) + "...");

    const executablePath = this.findNativeBinary();
    if (executablePath) {
      console.log("[sdk-provider] using native binary:", executablePath);
    }

    const options: Options & { pathToClaudeCodeExecutable?: string } = {
      cwd: this._cwd,
      includePartialMessages: true,
      persistSession: true,
      env: this.buildEnv(),
    };
    if (this._modelConfig?.ANTHROPIC_MODEL) {
      options.model = this._modelConfig.ANTHROPIC_MODEL;
    }
    // 始终设置 skills：空数组 = 仅内置技能，非空 = 内置 + 指定的自定义技能
    options.skills = this._enabledSkills.length > 0 ? this._enabledSkills : [];
    if (this._systemRules) {
      options.systemPrompt = this._systemRules;
    }
    if (resumeSessionId) {
      options.resume = resumeSessionId;
    }
    if (this._permissionMode === 'auto') {
      options.permissionMode = "bypassPermissions" as any;
    } else {
      options.canUseTool = this.handleCanUseTool.bind(this);
    }
    if (executablePath) {
      options.pathToClaudeCodeExecutable = executablePath;
    }

    const self = this;
    // AsyncGenerator as prompt: stays alive across turns, messages flow
    // through _messageQueue. Eliminates start→end→resume race conditions.
    async function* messageStream(): AsyncGenerator<SDKUserMessage> {
      if (initialPrompt) {
        yield {
          type: "user",
          message: { role: "user", content: initialPrompt },
          parent_tool_use_id: null,
        } as SDKUserMessage;
      } else if (resumeSessionId) {
        // Resume needs at least one prompt to unblock the SDK query loop.
        // Yield an empty continuation message so the SDK loads session history.
        yield {
          type: "user",
          message: { role: "user", content: "" },
          parent_tool_use_id: null,
        } as SDKUserMessage;
      }
      while (!self._aborted) {
        while (self._messageQueue.length > 0) {
          yield self._messageQueue.shift()!;
        }
        if (self._aborted) break;
        await new Promise<void>((resolve) => {
          self._messageResolver = resolve;
        });
      }
    }

    try {
      this.queryHandle = query({ prompt: messageStream(), options });
    } catch (err: any) {
      if (err?.message?.includes("eventTargets")) {
        console.warn("[sdk-provider] AbortSignal compat: retrying without abort controller");
        options.abortController = undefined as any;
        this.queryHandle = query({ prompt: messageStream(), options });
      } else {
        throw err;
      }
    }

    this.isRunning = true;

    this.runLoop().catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[sdk-provider] loop error:", message);
      this.callbacks?.onError?.(message);
      this.isRunning = false;
      this.callbacks?.onExit?.(1);
    });
  }

  /**
   * 发送用户消息。活跃 query 时推入 AsyncIterable 队列；
   * query 已终止时用 resume 重启保留上下文。
   */
  sendMessage(content: string): void {
    console.log(`[sdk-provider] sendMessage: isRunning=${this.isRunning}, hasQueryHandle=${!!this.queryHandle}, sessionId=${this._sessionId}`);
    if (!this.queryHandle || !this.isRunning) {
      // 已终止或未启动 → 传 _sessionId 保留会话历史
      console.log(`[sdk-provider] → calling start() (resume=${this._sessionId || 'fresh'})`);
      this.start(content, this._sessionId || undefined);
      return;
    }

    // 活跃会话 → 推入消息队列
    console.log("[sdk-provider] → queueing message:", content.substring(0, 50));
    const userMsg: SDKUserMessage = {
      type: "user",
      message: { role: "user", content },
      parent_tool_use_id: null,
    };
    this._messageQueue.push(userMsg);
    if (this._messageResolver) {
      this._messageResolver();
      this._messageResolver = null;
    }
  }

  /**
   * 恢复历史会话（仅显示历史，不发消息）。
   * 调用 start() 但不传 initialPrompt，仅传 resumeSessionId。
   */
  resumeSession(sessionId: string): void {
    this.start(undefined, sessionId);
  }

  /** Trigger manual context compaction via slash command. */
  compact(): void {
    if (!this.queryHandle || !this.isRunning) return;
    const compactMsg: SDKUserMessage = {
      type: "user",
      message: { role: "user", content: "/compact" },
      parent_tool_use_id: null,
    };
    this._messageQueue.push(compactMsg);
    if (this._messageResolver) {
      this._messageResolver();
      this._messageResolver = null;
    }
  }

  /** Get current context window usage breakdown. */
  async getContextUsage(): Promise<import("./claude-types").ContextUsage | null> {
    if (!this.queryHandle || !this.isRunning) return null;
    try {
      const usage = await this.queryHandle.getContextUsage();
      return {
        categories: usage.categories?.map((c: any) => ({
          name: c.name,
          tokens: c.tokens,
          color: c.color,
        })) || [],
        totalTokens: usage.totalTokens,
        maxTokens: usage.maxTokens || usage.rawMaxTokens,
        percentage: usage.percentage,
        autoCompactThreshold: usage.autoCompactThreshold,
        isAutoCompactEnabled: usage.isAutoCompactEnabled,
      };
    } catch {
      return null;
    }
  }

  /** 终止 query 并打断 AsyncIterable 等待循环。 */
  kill(): void {
    this._aborted = true;
    if (this._messageResolver) {
      this._messageResolver();
      this._messageResolver = null;
    }
    if (this.queryHandle) {
      this.queryHandle.close();
      this.queryHandle = null;
    }
    this.isRunning = false;
    this._stopMessageConsumer();
    this._pendingMessages.length = 0;
  }

  /** Set the session ID without starting a query (for history restore). */
  setSessionId(sessionId: string): void {
    this._sessionId = sessionId;
  }

  /** Reset all state so next sendMessage() starts a fresh session. */
  reset(): void {
    this.kill();
    this._sessionId = null;
  }

  dispose(): void {
    this.kill();
  }

  /**
   * 解除回调绑定但不终止 query/session.
   * View 关闭时调用，保留 SDK session 在后台运行.
   */
  detach(): void {
    if (this.pendingApproval) {
      this.pendingApproval.resolve({
        behavior: "deny",
        message: "Session detached — pending approval rejected",
      });
      this.pendingApproval = null;
    }
    this.callbacks = null;
  }

  /** 重新绑定回调 (View 重新打开时调用) */
  reattach(callbacks: ClaudeStreamCallbacks): void {
    this.callbacks = callbacks;
  }

  // ─── Permission Resolution ───

  resolvePermission(allow: boolean, updatedInput?: Record<string, unknown>): void {
    if (!this.pendingApproval) {
      console.warn("[sdk-provider] resolvePermission called but no pending approval");
      return;
    }
    console.log("[sdk-provider] resolving permission:", allow ? "allow" : "deny");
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

  // ─── Native Binary Resolution ───

  private findNativeBinary(): string | undefined {
    const platform = `${process.platform}-${process.arch}`;
    const pkgName = `@anthropic-ai/claude-agent-sdk-${platform}`;
    const binaryName = process.platform === "win32" ? "claude.exe" : "claude";
    console.log("[sdk-provider] findNativeBinary platform:", platform, "pluginDir:", this._pluginDir);

    const fs = require("fs");
    const candidates: string[] = [];

    candidates.push(path.join(this._pluginDir, "node_modules", pkgName, binaryName));

    try {
      const vaultPath = path.resolve(this._pluginDir, "..", "..");
      candidates.push(path.join(vaultPath, "node_modules", pkgName, binaryName));
      candidates.push(path.join(path.resolve(vaultPath, ".."), "node_modules", pkgName, binaryName));
    } catch {
      // ignore path resolution errors
    }

    if (typeof require.resolve === "function") {
      try {
        const pkgJsonPath = require.resolve(`${pkgName}/package.json`);
        candidates.push(path.join(path.dirname(pkgJsonPath), binaryName));
      } catch {
        // ignore
      }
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
      console.log("[sdk-provider] checking:", normalized, "exists:", fs.existsSync(normalized));
      if (fs.existsSync(normalized)) {
        return normalized;
      }
    }

    console.warn("[sdk-provider] native binary not found for", platform);
    return undefined;
  }

  // ─── Internal ───

  // ── Message queue: decouples SDK delivery from UI processing ──
  private _pendingMessages: SDKMessage[] = [];
  private _consumerRafId = 0;

  /**
   * Producer: manually pulls messages from the SDK iterator with an explicit
   * MessageChannel yield between pulls. Unlike setImmediate/setTimeout(0),
   * MessageChannel posts a true macrotask that runs AFTER rAF callbacks,
   * ensuring the consumer always gets a frame to process queued messages
   * before the producer pulls the next one.
   */
  private async runLoop(): Promise<void> {
    if (!this.queryHandle) return;

    this._startMessageConsumer();

    const iterator = this.queryHandle[Symbol.asyncIterator]();
    let msgCount = 0;
    let totalNextMs = 0;

    const pullNext = (): void => {
      const t0 = performance.now();
      iterator.next().then(({ value, done }) => {
        const elapsed = performance.now() - t0;
        totalNextMs += elapsed;
        if (elapsed > 50) {
          console.warn(`[sdk-provider] SLOW iterator.next(): ${elapsed.toFixed(0)}ms (msg #${msgCount})`);
        }

        if (done) {
          console.log(`[sdk-provider] query loop ended (${msgCount} msgs, ${totalNextMs.toFixed(0)}ms total next() time), draining`);
          this.isRunning = false;
          this._drainRemainingAndExit();
          return;
        }

        msgCount++;
        this._pendingMessages.push(value);

        // MessageChannel postMessage runs as a macrotask AFTER the browser
        // has processed rAF callbacks and input events. This ensures the
        // consumer (rAF-based) gets priority between iterator pulls.
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = pullNext;
        port2.postMessage(null);
      }).catch((err) => {
        console.error("[sdk-provider] iterator error:", err);
        this.isRunning = false;
        this._drainRemainingAndExit();
      });
    };

    pullNext();
  }

  /** Start the rAF-based message consumer with 6ms-per-frame budget. */
  private _startMessageConsumer(): void {
    const consume = () => {
      const deadline = performance.now() + 6;
      while (this._pendingMessages.length > 0) {
        if (performance.now() > deadline) {
          this._consumerRafId = requestAnimationFrame(consume);
          return;
        }
        const msg = this._pendingMessages.shift()!;
        const t0 = performance.now();
        try {
          this.dispatchMessage(msg);
        } catch (err) {
          console.error("[sdk-provider] dispatch error:", err);
        }
        const elapsed = performance.now() - t0;
        if (elapsed > 8) {
          console.warn(`[sdk-provider] SLOW dispatch: type="${msg.type}" elapsed=${elapsed.toFixed(1)}ms`);
        }
      }
      if (this.isRunning) {
        this._consumerRafId = requestAnimationFrame(consume);
      }
    };
    this._consumerRafId = requestAnimationFrame(consume);
  }

  /** Drain remaining messages after producer stops, then fire onExit. */
  private _drainRemainingAndExit(): void {
    this._stopMessageConsumer(); // Stop regular consumer to avoid overlap
    const drain = () => {
      const deadline = performance.now() + 6;
      while (this._pendingMessages.length > 0) {
        if (performance.now() > deadline) {
          requestAnimationFrame(drain);
          return;
        }
        const msg = this._pendingMessages.shift()!;
        try {
          this.dispatchMessage(msg);
        } catch (err) {
          console.error("[sdk-provider] drain error:", err);
        }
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

  private async handleCanUseTool(
    toolName: string,
    input: Record<string, unknown>,
    options: Parameters<CanUseTool>[2]
  ): Promise<PermissionResult> {
    if (!this.callbacks) {
      return { behavior: "deny", message: "Session detached" };
    }
    console.log("[sdk-provider] canUseTool:", toolName, options.toolUseID);

    const toolInfo: DeniedToolCall = {
      toolUseId: options.toolUseID,
      toolName,
      toolInput: input,
      errorMessage: options.title || `${toolName} 需要确认`,
    };

    this.callbacks.onPermissionDenied?.([toolInfo]);

    return new Promise<PermissionResult>((resolve) => {
      this.pendingApproval = { resolve, toolInfo };
    });
  }

  private dispatchMessage(msg: SDKMessage): void {
    if (!this.callbacks) return;
    switch (msg.type) {
      case "system": {
        if (msg.subtype === "init") {
          this._sessionId = msg.session_id;
          const initEvent: SystemInitEvent = {
            type: "system",
            subtype: "init",
            session_id: msg.session_id,
            tools: msg.tools,
            model: msg.model,
            slash_commands: (msg as any).slash_commands ?? [],
            skills: (msg as any).skills ?? [],
          };
          this.callbacks.onInit?.(initEvent);
        } else if (msg.subtype === "compact_boundary") {
          this.callbacks.onCompactBoundary?.(msg as any);
        } else if (msg.subtype === "status") {
          this.callbacks.onStatus?.(msg as any);
        }
        break;
      }

      case "stream_event": {
        const streamEvent: StreamEvent = {
          type: "stream_event",
          event: msg.event as StreamEvent["event"],
          session_id: msg.session_id,
          parent_tool_use_id: msg.parent_tool_use_id,
        };
        this.callbacks.onStreamEvent?.(streamEvent);
        break;
      }

      case "assistant": {
        const assistantEvent: AssistantEvent = {
          type: "assistant",
          message: msg.message as unknown as AssistantEvent["message"],
          session_id: msg.session_id,
        };
        this.callbacks.onAssistant?.(assistantEvent);
        break;
      }

      case "user": {
        const toolResultEvent: ToolResultEvent = {
          type: "user",
          message: msg.message as ToolResultEvent["message"],
          session_id: msg.session_id ?? "",
          parent_tool_use_id: msg.parent_tool_use_id ?? null,
        };
        this.callbacks.onToolResult?.(toolResultEvent);
        break;
      }

      case "result": {
        const resultEvent: ResultEvent = {
          type: "result",
          subtype: msg.subtype,
          is_error: msg.is_error,
          duration_ms: msg.duration_ms,
          num_turns: msg.num_turns,
          session_id: msg.session_id,
          total_cost_usd: msg.total_cost_usd,
          usage: msg.usage as ResultEvent["usage"],
        };
        this.callbacks.onResult?.(resultEvent);
        break;
      }

      default:
        break;
    }
  }
}
