// sdk-worker.ts — Runs the @anthropic-ai/claude-agent-sdk query() in a Node.js
// Worker Thread. All synchronous SDK work (child_process I/O, JSON parsing) runs
// off the main thread. Communication is via worker_threads parentPort messages.
//
// Protocol (parent → worker):
//   { type: "start", options, initialPrompt?, resumeSessionId? }
//   { type: "message", content: string }
//   { type: "approve", toolUseID: string }
//   { type: "deny", toolUseID: string, message: string }
//   { type: "kill" }
//
// Protocol (worker → parent):
//   { type: "message", msg: SDKMessage }
//   { type: "permission", tool: DeniedToolCall }
//   { type: "exit", code: number }
//   { type: "error", message: string }

import { parentPort } from "node:worker_threads";
import {
  query,
  type SDKUserMessage,
  type SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";

let aborted = false;
let msgResolve: (() => void) | null = null;
const msgQueue: { type: "user"; message: { role: "user"; content: string }; parent_tool_use_id: null }[] = [];

let permResolve: ((result: { behavior: "allow" } | { behavior: "deny"; message: string }) => void) | null = null;
let permReject: ((err: Error) => void) | null = null;

parentPort!.on("message", (msg: any) => {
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

async function* messageStream(initialPrompt?: string): AsyncGenerator<SDKUserMessage> {
  if (initialPrompt) {
    yield {
      type: "user",
      message: { role: "user", content: initialPrompt },
      parent_tool_use_id: null,
    } as SDKUserMessage;
  }
  while (!aborted) {
    while (msgQueue.length > 0) {
      yield msgQueue.shift()! as SDKUserMessage;
    }
    if (aborted) break;
    await new Promise<void>((resolve) => {
      msgResolve = resolve;
    });
  }
}

async function handleCanUseTool(
  toolName: string,
  input: Record<string, unknown>,
  opts: { toolUseID: string; title?: string }
): Promise<{ behavior: "allow" } | { behavior: "deny"; message: string }> {
  parentPort!.postMessage({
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

  const opts: any = {
    cwd: options.cwd,
    includePartialMessages: true,
    persistSession: true,
    env: options.env,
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

  const q = query({ prompt: messageStream(initialPrompt), options: opts });

  try {
    for await (const msg of q) {
      if (aborted) break;
      parentPort!.postMessage({ type: "message", msg });
    }
    parentPort!.postMessage({ type: "exit", code: 0 });
  } catch (err: any) {
    parentPort!.postMessage({ type: "error", message: err?.message || String(err) });
  }
}

// Wait for the start command, then run
parentPort!.once("message", (startMsg: any) => {
  if (startMsg.type === "start") {
    runQuery(startMsg).catch((err: any) => {
      parentPort!.postMessage({ type: "error", message: err?.message || String(err) });
    });
  }
});
