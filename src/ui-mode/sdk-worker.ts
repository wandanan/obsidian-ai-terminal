// sdk-worker.ts — Runs the @anthropic-ai/claude-agent-sdk query() in a forked
// child process. All synchronous SDK work (child_process I/O, JSON parsing) runs
// off the main thread. Communication is via process.send / process.on('message').
//
// Protocol (parent → child):
//   { type: "start", options, initialPrompt?, resumeSessionId? }
//   { type: "message", content: string }
//   { type: "approve", toolUseID: string }
//   { type: "deny", toolUseID: string, message: string }
//   { type: "kill" }
//
// Protocol (child → parent):
//   { type: "message", msg: SDKMessage }
//   { type: "permission", tool: DeniedToolCall }
//   { type: "exit", code: number }
//   { type: "error", message: string }

import {
  query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";

const send = (msg: unknown) => {
  if (typeof process.send === "function") process.send(msg);
};

let aborted = false;
let msgResolve: (() => void) | null = null;
const msgQueue: { type: "user"; message: { role: "user"; content: string }; parent_tool_use_id: null }[] = [];

let permResolve: ((result: { behavior: "allow" } | { behavior: "deny"; message: string }) => void) | null = null;
let permReject: ((err: Error) => void) | null = null;

async function* messageStream(initialPrompt?: string): AsyncGenerator<SDKUserMessage> {
  if (initialPrompt) {
    console.error("[sdk-worker] messageStream: yielding initialPrompt (len=" + initialPrompt.length + ")");
    yield {
      type: "user",
      message: { role: "user", content: initialPrompt },
      parent_tool_use_id: null,
    } as SDKUserMessage;
  } else {
    console.error("[sdk-worker] messageStream: no initialPrompt, waiting for messages");
  }
  while (!aborted) {
    while (msgQueue.length > 0) {
      const msg = msgQueue.shift()!;
      console.error("[sdk-worker] messageStream: yielding queued message");
      yield msg as SDKUserMessage;
    }
    if (aborted) break;
    await new Promise<void>((resolve) => {
      msgResolve = resolve;
    });
  }
  console.error("[sdk-worker] messageStream: ended (aborted=" + aborted + ")");
}

async function handleCanUseTool(
  toolName: string,
  input: Record<string, unknown>,
  opts: { toolUseID: string; title?: string }
): Promise<{ behavior: "allow" } | { behavior: "deny"; message: string }> {
  send({
    type: "permission",
    tool: {
      toolUseId: opts.toolUseID,
      toolName,
      toolInput: input,
      errorMessage: opts.title || `${toolName} needs confirmation`,
    },
  });
  return new Promise((resolve, reject) => {
    permResolve = resolve;
    permReject = reject;
  });
}

async function runQuery(startMsg: any): Promise<void> {
  const { options, initialPrompt, resumeSessionId } = startMsg;

  // Strip ELECTRON_RUN_AS_NODE from env — it leaks from fork() and would
  // confuse the claude binary if it uses Electron-style packaging.
  const safeEnv: Record<string, string> = {};
  if (options.env) {
    for (const [k, v] of Object.entries(options.env as Record<string, string>)) {
      if (k !== "ELECTRON_RUN_AS_NODE" && v !== undefined) safeEnv[k] = v;
    }
  }
  console.error("[sdk-worker] env keys:", Object.keys(safeEnv).join(", "));
  console.error("[sdk-worker] ANTHROPIC_MODEL=" + (safeEnv.ANTHROPIC_MODEL || "(unset)"));
  console.error("[sdk-worker] ANTHROPIC_BASE_URL=" + (safeEnv.ANTHROPIC_BASE_URL || "(unset)"));
  console.error("[sdk-worker] has ANTHROPIC_AUTH_TOKEN=" + (!!safeEnv.ANTHROPIC_AUTH_TOKEN));

  const opts: any = {
    cwd: options.cwd,
    includePartialMessages: true,
    persistSession: true,
    env: safeEnv,
    ...(options.model ? { model: options.model } : {}),
    ...(options.systemPrompt ? { systemPrompt: options.systemPrompt } : {}),
    ...(options.skills !== undefined ? { skills: options.skills } : {}),
    ...(resumeSessionId ? { resume: resumeSessionId } : {}),
  };

  if (options.permissionMode === "bypassPermissions") {
    opts.permissionMode = "bypassPermissions";
  } else {
    opts.canUseTool = handleCanUseTool as any;
  }

  if (options.pathToClaudeCodeExecutable) {
    opts.pathToClaudeCodeExecutable = options.pathToClaudeCodeExecutable;
  }

  console.error("[sdk-worker] calling query(), cwd=" + opts.cwd + ", model=" + (opts.model || "(default)"));
  console.error("[sdk-worker] pathToClaudeCodeExecutable=" + (opts.pathToClaudeCodeExecutable || "(unset)"));

  const q = query({ prompt: messageStream(initialPrompt), options: opts });
  console.error("[sdk-worker] query() returned, type=" + typeof q);

  try {
    let msgCount = 0;
    for await (const msg of q) {
      msgCount++;
      if (aborted) break;
      send({ type: "message", msg });
    }
    console.error("[sdk-worker] query() iteration complete, messages=" + msgCount);
    send({ type: "exit", code: 0 });
  } catch (err: any) {
    console.error("[sdk-worker] query() error:", err?.message || String(err));
    send({ type: "error", message: err?.message || String(err) });
  }
}

// Log startup immediately so we can tell whether the module even loads
console.error("[sdk-worker] started, pid=" + process.pid + ", cwd=" + process.cwd());

// Register runtime message handler only AFTER receiving the start command.
// This ensures the first message is always handled as "start" and avoids any
// race where an unexpected message could be consumed by process.once.
let runtimeHandlerRegistered = false;
function registerRuntimeHandler(): void {
  if (runtimeHandlerRegistered) return;
  runtimeHandlerRegistered = true;
  process.on("message", (msg: any) => {
    switch (msg.type) {
      case "message":
        msgQueue.push({
          type: "user",
          message: { role: "user" as const, content: msg.content },
          parent_tool_use_id: null,
        });
        msgResolve?.();
        break;
      case "approve":
        permResolve?.({ behavior: "allow" });
        permResolve = null;
        permReject = null;
        break;
      case "deny":
        permResolve?.({ behavior: "deny", message: msg.message || "Denied" });
        permResolve = null;
        permReject = null;
        break;
      case "kill":
        aborted = true;
        msgResolve?.();
        permReject?.(new Error("killed"));
        permResolve = null;
        permReject = null;
        break;
    }
  });
  console.error("[sdk-worker] runtime handler registered");
}

// Wait for the start command (once: auto-removes after first match)
process.once("message", (startMsg: any) => {
  console.error("[sdk-worker] received first IPC message, type=" + (startMsg.type || "unknown"));
  if (startMsg.type !== "start") {
    console.error("[sdk-worker] expected start message but got type=" + startMsg.type);
    send({ type: "error", message: "expected start message, got " + startMsg.type });
    return;
  }
  registerRuntimeHandler();
  console.error("[sdk-worker] received start command, cwd=" + (startMsg.options?.cwd || "?"));
  runQuery(startMsg).catch((err: any) => {
    console.error("[sdk-worker] runQuery error:", err?.message || String(err));
    send({ type: "error", message: err?.message || String(err) });
  });
});

// Catch uncaught errors
process.on("uncaughtException", (err: Error) => {
  console.error("[sdk-worker] uncaughtException:", err.message);
  send({ type: "error", message: "uncaught: " + err.message });
  process.exit(1);
});
process.on("unhandledRejection", (reason: unknown) => {
  console.error("[sdk-worker] unhandledRejection:", String(reason));
});

