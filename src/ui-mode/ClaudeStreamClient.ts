// ClaudeStreamClient.ts — 结构化通信层
// 通过 claude -p --output-format stream-json --input-format stream-json
// 与 Claude Code 进行 JSON 事件流通信，替代 PTY + 启发式解析

import { spawn, type ChildProcess } from "node:child_process";
import { isPermissionError } from "../utils";
import type {
  SystemInitEvent,
  StreamEvent,
  AssistantEvent,
  ResultEvent,
  ToolResultEvent,
  UserMessage,
  PermissionMode,
  DeniedToolCall,
  ClaudeStreamCallbacks,
} from "./claude-types";

// Re-export types for consumers
export type {
  SystemInitEvent,
  StreamEvent,
  AssistantEvent,
  ResultEvent,
  ToolResultEvent,
  DeniedToolCall,
} from "./claude-types";

// ─── ClaudeStreamClient ───

export class ClaudeStreamClient {
  private process: ChildProcess | null = null;
  private sessionId: string | null = null;
  private callbacks: ClaudeStreamCallbacks;
  private inputBuf = "";
  private isRunning = false;
  private _cwd: string;
  private permissionMode: PermissionMode;

  // 跟踪 tool_use 块以便匹配后续的权限拒绝
  private pendingToolUses: Map<string, { name: string; inputJson: string }> = new Map();

  constructor(cwd: string, callbacks: ClaudeStreamCallbacks, permissionMode: PermissionMode = "auto-approve") {
    this._cwd = cwd;
    this.callbacks = callbacks;
    this.permissionMode = permissionMode;
  }

  get cwd(): string {
    return this._cwd;
  }

  get activeSessionId(): string | null {
    return this.sessionId;
  }

  get running(): boolean {
    return this.isRunning;
  }

  /**
   * 启动新的 Claude Code 会话
   */
  start(): void {
    if (this.process) {
      this.kill();
    }

    this.pendingToolUses.clear();
    console.log("[claude-stream] starting claude stream client, cwd:", this._cwd, "mode:", this.permissionMode);

    const args = [
      "-p",
      "--output-format", "stream-json",
      "--input-format", "stream-json",
      "--verbose",
      "--include-partial-messages",
    ];
    if (this.permissionMode === "auto-approve") {
      args.push("--dangerously-skip-permissions");
    }

    this.process = spawn("claude", args, {
      cwd: this._cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env },
      shell: true,
    });

    this.isRunning = true;
    this.inputBuf = "";

    console.log("[claude-stream] process pid:", this.process.pid);

    this.setupStdioHandlers("start");
  }

  /**
   * 续接已有会话
   */
  resume(sessionId: string): void {
    if (this.process) {
      this.kill();
    }

    this.pendingToolUses.clear();
    console.log("[claude-stream] resuming session:", sessionId);

    const args = [
      "-p",
      "--output-format", "stream-json",
      "--input-format", "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--resume", sessionId,
    ];
    if (this.permissionMode === "auto-approve") {
      args.push("--dangerously-skip-permissions");
    }

    this.process = spawn("claude", args, {
      cwd: this._cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env },
      shell: true,
    });

    this.isRunning = true;
    this.inputBuf = "";
    this.sessionId = sessionId;

    console.log("[claude-stream] resume process pid:", this.process.pid);

    this.setupStdioHandlers("resume");
  }

  /**
   * 带权限的重新执行（用户审批后的第二轮）
   */
  resumeWithPermissions(sessionId: string, userMessage: string): void {
    if (this.process) {
      this.kill();
    }

    this.pendingToolUses.clear();
    console.log("[claude-stream] resuming with permissions, session:", sessionId);

    this.process = spawn("claude", [
      "-p",
      "--output-format", "stream-json",
      "--input-format", "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--dangerously-skip-permissions",
      "--resume", sessionId,
    ], {
      cwd: this._cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env },
      shell: true,
    });

    this.isRunning = true;
    this.inputBuf = "";
    this.sessionId = sessionId;

    console.log("[claude-stream] reexec process pid:", this.process.pid);

    this.setupStdioHandlers("reexec");

    // 立即发送审批消息并关闭 stdin
    this.sendMessage(userMessage);
    this.endInput();
  }

  /**
   * 发送用户消息
   */
  sendMessage(content: string): void {
    if (!this.process || !this.isRunning) return;

    const msg: UserMessage = {
      type: "user",
      message: {
        role: "user",
        content,
      },
    };
    this.process.stdin!.write(JSON.stringify(msg) + "\n");
  }

  /**
   * 结束当前轮次的输入（关闭 stdin 触发 Claude Code 处理并返回结果）
   */
  endInput(): void {
    if (this.process && this.process.stdin!.writable) {
      this.process.stdin!.end();
    }
  }

  /**
   * 终止进程
   */
  kill(): void {
    if (this.process) {
      this.process.kill();
      this.process = null;
    }
    this.isRunning = false;
  }

  /**
   * 完全销毁
   */
  dispose(): void {
    this.kill();
  }

  // ─── 内部方法 ───

  private setupStdioHandlers(label: string): void {
    this.process.stdout!.setEncoding("utf8");
    this.process.stdout!.on("data", (chunk: string) => {
      console.log(`[claude-stream] ${label} stdout:`, chunk.substring(0, 200));
      this.inputBuf += chunk;
      const lines = this.inputBuf.split("\n");
      this.inputBuf = lines.pop()!;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          this.handleMessage(JSON.parse(trimmed));
        } catch {
          // 忽略无法解析的行
        }
      }
    });

    this.process.stderr!.setEncoding("utf8");
    this.process.stderr!.on("data", (chunk: string) => {
      console.log(`[claude-stream] ${label} stderr:`, chunk.substring(0, 200));
    });

    this.process.on("error", (err: Error) => {
      console.error(`[claude-stream] ${label} error:`, err.message);
      this.isRunning = false;
      this.callbacks.onError?.(err.message);
    });

    this.process.on("exit", (code) => {
      console.log(`[claude-stream] ${label} exit, code:`, code);
      this.isRunning = false;
      this.callbacks.onExit?.(code);
    });
  }

  private handleMessage(msg: ClaudeOutputEvent): void {
    switch (msg.type) {
      case "system":
        if (msg.subtype === "init") {
          this.sessionId = msg.session_id;
          this.callbacks.onInit?.(msg);
        }
        break;

      case "stream_event": {
        const se = msg as StreamEvent;
        this.trackToolUse(se);
        this.callbacks.onStreamEvent?.(se);
        break;
      }

      case "assistant": {
        // assistant 快照中提取 tool_use 信息用于跟踪
        const ae = msg as AssistantEvent;
        for (const block of ae.message.content) {
          if (block.type === "tool_use" && block.id) {
            this.pendingToolUses.set(block.id, {
              name: block.name,
              inputJson: JSON.stringify(block.input),
            });
          }
        }
        this.callbacks.onAssistant?.(ae);
        break;
      }

      case "user": {
        const te = msg as ToolResultEvent;
        const toolResults = te.message.content.filter(c => c.type === "tool_result");

        if (toolResults.length > 0) {
          // 检查是否有权限拒绝
          const deniedTools: DeniedToolCall[] = [];
          for (const item of toolResults) {
            if (item.is_error && isPermissionError(item.content)) {
              const pending = this.pendingToolUses.get(item.tool_use_id);
              if (pending) {
                let parsedInput: Record<string, unknown> = {};
                try { parsedInput = JSON.parse(pending.inputJson); } catch { /* ignore */ }
                deniedTools.push({
                  toolUseId: item.tool_use_id,
                  toolName: pending.name,
                  toolInput: parsedInput,
                  errorMessage: item.content,
                });
              }
            }
          }

          if (deniedTools.length > 0) {
            this.callbacks.onPermissionDenied?.(deniedTools);
          }

          // 也触发常规 tool_result 回调（UI 可用于非权限错误的结果显示）
          this.callbacks.onToolResult?.(te);
        }
        break;
      }

      case "result":
        this.isRunning = false;
        this.callbacks.onResult?.(msg as ResultEvent);
        break;

      default:
        // 未知事件类型，忽略
        break;
    }
  }

  /** 从 stream_event 中跟踪 tool_use 块 */
  private trackToolUse(event: StreamEvent): void {
    const e = event.event;

    if (e.type === "content_block_start") {
      const block = e.content_block;
      if ("type" in block && block.type === "tool_use") {
        this.pendingToolUses.set((block as { id: string }).id, {
          name: (block as { name: string }).name,
          inputJson: "",
        });
      }
    }

    if (e.type === "content_block_delta") {
      const delta = e.delta;
      if ("type" in delta && delta.type === "input_json_delta") {
        // 找到当前 index 对应的 tool_use（按 index 追踪）
        // 注意：content_block_delta 有 index，可以匹配到 content_block_start
        // 简化处理：追加到最后一个未完成的 tool_use
        for (const [, entry] of this.pendingToolUses) {
          // inputJson 为空字符串表示刚开始接收
          // 我们无法精确匹配 index → id，但大多数情况只有一个活跃的 tool_use
        }
      }
    }
  }
}
