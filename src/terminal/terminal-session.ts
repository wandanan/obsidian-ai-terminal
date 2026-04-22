import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import type { DisposableLike, TerminalSpawnConfig } from "../core/types";

interface BridgeMessage {
  type: string;
  data?: string;
  exitCode?: number;
  message?: string;
}

export class TerminalSession {
  private bridge: ChildProcess | null = null;
  private readonly dataHandlers = new Set<(data: string) => void>();
  private readonly exitHandlers = new Set<(message: string) => void>();
  private exited = false;
  private ready = false;
  private readonly pendingWrites: string[] = [];
  private inputBuf = "";

  constructor(
    pluginDir: string,
    spawnConfig: TerminalSpawnConfig,
    cols: number,
    rows: number
  ) {
    const bridgeScript = join(pluginDir, "pty-bridge.js");

    console.log("[term-session] spawning bridge:", bridgeScript);

    this.bridge = spawn("node", [bridgeScript], {
      cwd: pluginDir,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env },
    });

    console.log("[term-session] bridge pid:", this.bridge.pid);

    // Read bridge stdout — newline-delimited JSON
    this.bridge.stdout!.setEncoding("utf8");
    this.bridge.stdout!.on("data", (chunk: string) => {
      this.inputBuf += chunk;
      const lines = this.inputBuf.split("\n");
      this.inputBuf = lines.pop()!;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          this.handleBridgeMessage(JSON.parse(trimmed));
        } catch (_) { /* ignore malformed */ }
      }
    });

    // Capture bridge stderr for diagnostics
    this.bridge.stderr!.setEncoding("utf8");
    this.bridge.stderr!.on("data", (chunk: string) => {
      console.log("[term-session] bridge stderr:", chunk.trim());
    });

    this.bridge.on("error", (err: Error) => {
      console.error("[term-session] bridge error event:", err.message);
      this.exitHandlers.forEach((h) =>
        h(`[bridge error] ${err.message}`)
      );
    });

    this.bridge.on("exit", (code, signal) => {
      console.log("[term-session] bridge exit: code=", code, "signal=", signal);
      if (!this.exited) {
        this.exited = true;
        this.exitHandlers.forEach((h) =>
          h(`[bridge exited] code=${code ?? "unknown"}`)
        );
      }
    });

    // Send spawn command to the bridge
    console.log("[term-session] sending spawn:", spawnConfig.shellPath, spawnConfig.cwd);
    this.sendToBridge({
      type: "spawn",
      shellPath: spawnConfig.shellPath,
      shellArgs: spawnConfig.shellArgs,
      cwd: spawnConfig.cwd,
      env: spawnConfig.env,
      cols,
      rows,
    });
  }

  private sendToBridge(msg: Record<string, unknown>): void {
    if (this.bridge && !this.exited && this.bridge.stdin!.writable) {
      this.bridge.stdin!.write(JSON.stringify(msg) + "\n");
    }
  }

  private handleBridgeMessage(msg: BridgeMessage): void {
    console.log("[term-session] bridge msg:", msg.type, msg.type === "error" ? msg.message : "");
    switch (msg.type) {
      case "ready":
        this.ready = true;
        // Flush any writes that arrived before the PTY was ready
        while (this.pendingWrites.length > 0) {
          const data = this.pendingWrites.shift()!;
          this.sendToBridge({ type: "write", data });
        }
        break;
      case "data":
        if (msg.data) {
          this.dataHandlers.forEach((h) => h(msg.data!));
        }
        break;
      case "exit":
        this.exited = true;
        this.exitHandlers.forEach((h) =>
          h(`[process exited] code=${msg.exitCode ?? "unknown"}`)
        );
        break;
      case "error":
        this.exitHandlers.forEach((h) =>
          h(`[pty error] ${msg.message}`)
        );
        break;
    }
  }

  onData(handler: (data: string) => void): DisposableLike {
    this.dataHandlers.add(handler);
    return { dispose: () => this.dataHandlers.delete(handler) };
  }

  onExit(handler: (message: string) => void): DisposableLike {
    this.exitHandlers.add(handler);
    return { dispose: () => this.exitHandlers.delete(handler) };
  }

  write(data: string): void {
    if (this.exited) return;
    if (this.ready) {
      this.sendToBridge({ type: "write", data });
    } else {
      this.pendingWrites.push(data);
    }
  }

  resize(cols: number, rows: number): void {
    if (this.exited) return;
    if (cols > 0 && rows > 0) {
      this.sendToBridge({ type: "resize", cols, rows });
    }
  }

  dispose(): void {
    if (this.bridge && !this.exited) {
      this.sendToBridge({ type: "kill" });
      this.bridge.kill();
      this.bridge = null;
    }
    this.exited = true;
    this.dataHandlers.clear();
    this.exitHandlers.clear();
  }
}
