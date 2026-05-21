import esbuild from "esbuild";
import fs from "node:fs";
import process from "node:process";

const production = process.argv[2] === "production";

// 确保 dist 目录存在
fs.mkdirSync("dist", { recursive: true });
// 构建前删除旧文件，避免 Windows 文件锁导致覆写失败
try { fs.unlinkSync("dist/main.js"); } catch { /* 不存在则忽略 */ }
try { fs.unlinkSync("dist/sdk-worker.js"); } catch { /* 不存在则忽略 */ }

await esbuild.build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "node-pty",
    "node:module",
    "node:path",
    "node:process",
    "node:fs",
    "node:os",
    "node:child_process",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@codemirror/lang-markdown"
  ],
  format: "cjs",
  platform: "node",
  target: "es2018",
  supported: {
    "dynamic-import": false
  },
  sourcemap: production ? false : "inline",
  minify: production,
  outfile: "dist/main.js",
  logLevel: "info",
});

// Post-build patch: fix import.meta.url in bundled ESM->CJS SDK code
{
  let mainJs = fs.readFileSync("dist/main.js", "utf8");
  const regex = /fileURLToPath\)\(([a-zA-Z_$][a-zA-Z0-9_$]*)\.url\)/g;
  const varsToPatch = new Set();
  let m;
  while ((m = regex.exec(mainJs)) !== null) {
    varsToPatch.add(m[1]);
  }
  for (const varName of varsToPatch) {
    const firstUsage = mainJs.indexOf(`fileURLToPath)(${varName}.url)`);
    if (firstUsage === -1) continue;
    const before = mainJs.slice(0, firstUsage);
    const assignRe = new RegExp(`(var\\s+)?${varName}\\s*=\\s*\\{\\}`);
    const assignMatch = before.match(assignRe);
    if (assignMatch) {
      const oldAssign = assignMatch[0];
      const newAssign = oldAssign.replace("{}", '{url:require("url").pathToFileURL(__filename).href}');
      mainJs = mainJs.replace(oldAssign, newAssign);
      console.log(`  patched import.meta.url fallback for variable: ${varName}`);
    }
  }
  fs.writeFileSync("dist/main.js", mainJs);
}

// Build SDK Worker (Node.js Worker Thread — isolates SDK sync work off main thread)
await esbuild.build({
  entryPoints: ["src/ui-mode/sdk-worker.ts"],
  bundle: true,
  external: [
    "node:worker_threads",
    "node:child_process",
    "node:fs",
    "node:path",
    "node:os",
    "node:process",
    "node:module",
  ],
  format: "cjs",
  platform: "node",
  target: "es2018",
  supported: { "dynamic-import": false },
  minify: production,
  outfile: "dist/sdk-worker.js",
  logLevel: "info",
});
console.log("  sdk-worker.js  built");

// Copy the PTY bridge script to dist
fs.copyFileSync("src/pty-bridge.js", "dist/pty-bridge.js");
console.log("  pty-bridge.js  copied");

// Build styles.css: concatenate xterm.css + plugin styles + ui-mode styles
const xtermCss = fs.readFileSync("node_modules/@xterm/xterm/css/xterm.css", "utf8");
const pluginCss = fs.readFileSync("styles.css", "utf8");
const uiModeCss = fs.readFileSync("src/ui-mode/styles.css", "utf8");
fs.writeFileSync("dist/styles-out.css", xtermCss + "\n" + pluginCss + "\n" + uiModeCss);
console.log("  styles-out.css  built (@xterm/xterm v6 CSS + plugin styles + ui-mode styles)");
