import type { PtyRuntime } from "./types";
import { createRequire } from "node:module";
import { join } from "node:path";

export function loadPtyRuntime(pluginDir: string): PtyRuntime {
  const pluginRequire = createRequire(join(pluginDir, "main.js"));

  const ptyModule = pluginRequire("node-pty") as {
    spawn?: PtyRuntime["spawn"];
  };

  if (!ptyModule.spawn) {
    throw new Error("Missing runtime export from node-pty.");
  }

  return {
    spawn: ptyModule.spawn
  };
}
