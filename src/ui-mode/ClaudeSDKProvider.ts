// ClaudeSDKProvider.ts — Agent SDK 封装层
// 将 @anthropic-ai/claude-agent-sdk 的 query() API 映射到与 ClaudeStreamClient
// 兼容的回调接口，减少 UIModeView 的改动。

// Polyfill: SDK 内部的 EventEmitter.setMaxListeners 在 Electron renderer
// 中对 AbortSignal 调用失败，因为 SDK bundle 了自己的 EventEmitter。
// 直接给 AbortSignal.prototype 加上 Node.js 兼容方法。
(function patchAbortSignal() {
  const proto = AbortSignal.prototype as any;
  if (!proto.setMaxListeners) {
    proto.setMaxListeners = function () { return this; };
    proto.getMaxListeners = function () { return Infinity; };
    proto.listenerCount = function () { return 0; };
    proto.eventNames = function () { return []; };
  }
})();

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

export class ClaudeSDKProvider {
  private queryHandle: Query | null = null;
  private callbacks: ClaudeStreamCallbacks | null;
  private isRunning = false;
  private _cwd: string;
  private _pluginDir: string;
  private _sessionId: string | null = null;
  private _permissionMode: 'manual' | 'auto';

  // 权限审批等待队列
  private pendingApproval: {
    resolve: (result: PermissionResult) => void;
    toolInfo: DeniedToolCall;
  } | null = null;

  constructor(cwd: string, pluginDir: string, callbacks: ClaudeStreamCallbacks, permissionMode: 'manual' | 'auto' = 'auto') {
    this._cwd = cwd;
    this._pluginDir = pluginDir;
    this.callbacks = callbacks;
    this._permissionMode = permissionMode;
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

  /**
   * 启动新的 Claude Code 会话（fire-and-forget）
   */
  start(initialPrompt?: string): void {
    if (this.queryHandle) {
      this.kill();
    }

    console.log("[sdk-provider] starting query, cwd:", this._cwd);

    const executablePath = this.findNativeBinary();
    if (executablePath) {
      console.log("[sdk-provider] using native binary:", executablePath);
    }

    const options: Options & { pathToClaudeCodeExecutable?: string } = {
      cwd: this._cwd,
      includePartialMessages: true,
      persistSession: true,
    };
    if (this._permissionMode === 'auto') {
      options.permissionMode = "bypassPermissions" as any;
    } else {
      options.canUseTool = this.handleCanUseTool.bind(this);
    }
    if (executablePath) {
      options.pathToClaudeCodeExecutable = executablePath;
    }

    try {
      this.queryHandle = query({
        prompt: initialPrompt || "",
        options,
      });
    } catch (err: any) {
      if (err?.message?.includes("eventTargets")) {
        console.warn("[sdk-provider] AbortSignal compat: retrying without abort controller");
        options.abortController = undefined as any;
        this.queryHandle = query({ prompt: initialPrompt || "", options });
      } else {
        throw err;
      }
    }

    this.isRunning = true;

    // Fire-and-forget consumption loop
    this.runLoop().catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[sdk-provider] loop error:", message);
      this.callbacks?.onError?.(message);
      this.isRunning = false;
      this.callbacks?.onExit?.(1);
    });
  }

  /**
   * 发送用户消息（多轮对话）
   * 如果 query 未运行，以该消息启动新 query
   */
  sendMessage(content: string): void {
    if (!this.queryHandle || !this.isRunning) {
      this.start(content);
      return;
    }

    console.log("[sdk-provider] streamInput message:", content.substring(0, 50));

    const userMsg: SDKUserMessage = {
      type: "user",
      message: {
        role: "user",
        content,
      },
      parent_tool_use_id: null,
    };

    try {
      this.queryHandle
        .streamInput(
          (async function* () {
            yield userMsg;
          })()
        )
        .catch((err) => {
          console.error("[sdk-provider] streamInput error:", err);
        });
    } catch (err: any) {
      if (err?.message?.includes("eventTargets")) {
        console.warn("[sdk-provider] streamInput AbortSignal compat, falling back to start");
        this.start(content);
      } else {
        throw err;
      }
    }
  }

  /**
   * 续接已有会话（SDK 通过 resume option 实现）
   */
  resume(sessionId: string): void {
    if (this.queryHandle) {
      this.kill();
    }

    console.log("[sdk-provider] resuming session:", sessionId);

    const executablePath = this.findNativeBinary();
    const options: Options & { pathToClaudeCodeExecutable?: string } = {
      cwd: this._cwd,
      resume: sessionId,
      includePartialMessages: true,
      persistSession: true,
    };
    if (this._permissionMode === 'auto') {
      options.permissionMode = "bypassPermissions" as any;
    } else {
      options.canUseTool = this.handleCanUseTool.bind(this);
    }
    if (executablePath) {
      options.pathToClaudeCodeExecutable = executablePath;
    }

    try {
      this.queryHandle = query({
        prompt: "",
        options,
      });
    } catch (err: any) {
      if (err?.message?.includes("eventTargets")) {
        console.warn("[sdk-provider] resume AbortSignal compat, retrying");
        (options as any).abortController = undefined;
        this.queryHandle = query({ prompt: "", options });
      } else {
        throw err;
      }
    }

    this.isRunning = true;

    this.runLoop().catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[sdk-provider] resume loop error:", message);
      this.callbacks?.onError?.(message);
      this.isRunning = false;
      this.callbacks?.onExit?.(1);
    });
  }

  /**
   * 终止 query
   */
  kill(): void {
    if (this.queryHandle) {
      this.queryHandle.close();
      this.queryHandle = null;
    }
    this.isRunning = false;
  }

  dispose(): void {
    this.kill();
  }

  /**
   * 解除回调绑定但不终止 query/session.
   * View 关闭时调用，保留 SDK session 在后台运行.
   */
  detach(): void {
    // 保存 callbacks 引用（不再需要，但有 cleanup 时可用）
    // 清空 pendingApproval 以防止悬空 Promise
    if (this.pendingApproval) {
      this.pendingApproval.resolve({
        behavior: "deny",
        message: "Session detached — pending approval rejected",
      });
      this.pendingApproval = null;
    }
    // 清空 this.callbacks — 停止消息派发到旧 DOM
    this.callbacks = null;
    // 不清除 queryHandle — runLoop 继续运转
    // isRunning 保持 true
  }

  /**
   * 重新绑定回调 (View 重新打开时调用)
   */
  reattach(callbacks: ClaudeStreamCallbacks): void {
    this.callbacks = callbacks;
  }

  // ─── Permission Resolution (called by UIModeView) ───

  /**
   * 解决当前挂起的权限审批
   * @param allow true = 允许, false = 拒绝
   * @param updatedInput 可选的修改后输入参数
   */
  resolvePermission(allow: boolean, updatedInput?: Record<string, unknown>): void {
    if (!this.pendingApproval) {
      console.warn("[sdk-provider] resolvePermission called but no pending approval");
      return;
    }

    console.log("[sdk-provider] resolving permission:", allow ? "allow" : "deny");

    if (allow) {
      this.pendingApproval.resolve({
        behavior: "allow",
        updatedInput,
      });
    } else {
      this.pendingApproval.resolve({
        behavior: "deny",
        message: "用户拒绝了此操作",
      });
    }

    this.pendingApproval = null;
  }

  /** 是否有挂起的权限审批 */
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

    // 1) Obsidian 插件目录（stage-plugin.mjs 部署的目标）
    candidates.push(path.join(this._pluginDir, "node_modules", pkgName, binaryName));

    // 2) 从 pluginDir 向上回溯搜索 node_modules
    //    pluginDir 通常是 <vault>/.obsidian/plugins/<id>
    //    ../../ 指向 vault 根目录；../../../ 指向 vault 的父目录（常用于项目结构）
    try {
      const vaultPath = path.resolve(this._pluginDir, "..", "..");
      candidates.push(path.join(vaultPath, "node_modules", pkgName, binaryName));
      candidates.push(path.join(path.resolve(vaultPath, ".."), "node_modules", pkgName, binaryName));
    } catch {
      // ignore path resolution errors
    }

    // 3) require.resolve（在标准 Node/Electron 环境中可用时最准确）
    if (typeof require.resolve === "function") {
      try {
        const pkgJsonPath = require.resolve(`${pkgName}/package.json`);
        candidates.push(path.join(path.dirname(pkgJsonPath), binaryName));
      } catch {
        // ignore
      }
    }

    // 4) module.paths（Node 模块搜索路径，包含全局安装或外部 node_modules）
    if (typeof module !== "undefined" && Array.isArray(module.paths)) {
      for (const modPath of module.paths) {
        candidates.push(path.join(modPath, pkgName, binaryName));
      }
    }

    // 去重并检查存在性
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

  private async runLoop(): Promise<void> {
    if (!this.queryHandle) return;
    for await (const msg of this.queryHandle) {
      this.dispatchMessage(msg);
    }
    console.log("[sdk-provider] query loop ended");
    this.isRunning = false;
    this.callbacks?.onExit?.(0);
  }

  private async handleCanUseTool(
    toolName: string,
    input: Record<string, unknown>,
    options: Parameters<CanUseTool>[2]
  ): Promise<PermissionResult> {
    // detach 状态下自动拒绝工具调用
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

    // 通知 UI 显示审批卡片
    this.callbacks.onPermissionDenied?.([toolInfo]);

    // 等待用户决策（通过 resolvePermission 方法）
    return new Promise<PermissionResult>((resolve) => {
      this.pendingApproval = {
        resolve,
        toolInfo,
      };
    });
  }

  private dispatchMessage(msg: SDKMessage): void {
    // detach 状态：静默丢弃消息，runLoop 继续运行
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
          };
          this.callbacks.onInit?.(initEvent);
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
        // 其他消息类型暂时忽略
        break;
    }
  }
}
