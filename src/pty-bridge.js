/**
 * pty-bridge.js — Runs in a separate Node.js process (via child_process.spawn).
 * Loads node-pty here where worker_threads are supported, and communicates
 * with the Obsidian renderer via stdin/stdout newline-delimited JSON.
 *
 * Protocol (each message is one JSON line):
 *   Parent → Bridge (stdin):
 *     {"type":"spawn","shellPath":"...","shellArgs":[],"cwd":"...","env":{},"cols":120,"rows":30}
 *     {"type":"write","data":"..."}
 *     {"type":"resize","cols":80,"rows":24}
 *     {"type":"kill"}
 *
 *   Bridge → Parent (stdout):
 *     {"type":"ready"}
 *     {"type":"data","data":"..."}
 *     {"type":"exit","exitCode":0}
 *     {"type":"error","message":"..."}
 */
"use strict";

// --- Helpers ---
function send(msg) {
  try {
    process.stdout.write(JSON.stringify(msg) + "\n");
  } catch (_) { /* ignore */ }
}

// --- Top-level error guards ---
process.on("uncaughtException", (err) => {
  send({ type: "error", message: "uncaught: " + (err && err.message ? err.message : String(err)) });
  process.exit(1);
});
process.on("unhandledRejection", (err) => {
  send({ type: "error", message: "unhandled rejection: " + String(err) });
});

// --- Load node-pty ---
let pty;
try {
  pty = require("node-pty");
} catch (e) {
  send({ type: "error", message: "require node-pty failed: " + (e instanceof Error ? e.message : String(e)) });
  process.exit(1);
}

let ptyProcess = null;

// --- stdin line reader ---
let inputBuf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  inputBuf += chunk;
  const lines = inputBuf.split("\n");
  // Keep the last (possibly incomplete) piece in the buffer
  inputBuf = lines.pop();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      handleMessage(JSON.parse(trimmed));
    } catch (e) {
      // ignore malformed JSON
    }
  }
});
process.stdin.on("end", () => {
  if (ptyProcess) { ptyProcess.kill(); ptyProcess = null; }
  process.exit(0);
});

function handleMessage(msg) {
  switch (msg.type) {
    case "spawn": {
      try {
        const spawnEnv = Object.assign(
          { LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8", LC_CTYPE: "en_US.UTF-8" },
          msg.env || process.env
        );
        const shellArgs = msg.shellArgs || [];
        const isWinSpawn = process.platform === "win32";
        if (isWinSpawn && shellArgs.length === 0) {
          // Ensure PowerShell uses UTF-8 code page for Chinese character support
          shellArgs.push("-NoExit", "-Command",
            "chcp 65001 > $null; $OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new()");
        }
        ptyProcess = pty.spawn(msg.shellPath, shellArgs, {
          name: "xterm-256color",
          cols: msg.cols || 120,
          rows: msg.rows || 30,
          cwd: msg.cwd,
          env: spawnEnv,
        });
        ptyProcess.onData((data) => {
          send({ type: "data", data });
        });
        ptyProcess.onExit(({ exitCode }) => {
          send({ type: "exit", exitCode });
          ptyProcess = null;
        });
        send({ type: "ready" });
      } catch (e) {
        send({
          type: "error",
          message: e instanceof Error ? e.message : String(e),
        });
      }
      break;
    }
    case "write": {
      if (ptyProcess) ptyProcess.write(msg.data);
      break;
    }
    case "resize": {
      if (ptyProcess && msg.cols > 0 && msg.rows > 0) {
        ptyProcess.resize(msg.cols, msg.rows);
      }
      break;
    }
    case "kill": {
      if (ptyProcess) {
        ptyProcess.kill();
        ptyProcess = null;
      }
      break;
    }
  }
}
