import esbuild from "esbuild";
import fs from "node:fs";
import process from "node:process";

const production = process.argv[2] === "production";

// 构建前删除旧文件，避免 Windows 文件锁导致覆写失败
try { fs.unlinkSync("main.js"); } catch { /* 不存在则忽略 */ }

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
  outfile: "main.js",
  logLevel: "info",
  // define removed — post-build patch handles import.meta.url in bundled SDK
});

// Post-build patch: fix import.meta.url in bundled ESM->CJS SDK code
// esbuild replaces import.meta with an empty object {}, causing fileURLToPath(undefined) to crash.
// We locate all `fileURLToPath(XXX.url)` calls and patch the corresponding `XXX={}` assignment.
{
  let mainJs = fs.readFileSync("main.js", "utf8");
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
  fs.writeFileSync("main.js", mainJs);
}

// Copy the PTY bridge script to the output directory
fs.copyFileSync("src/pty-bridge.js", "pty-bridge.js");
console.log("  pty-bridge.js  copied");

// Build styles.css: concatenate xterm.css + plugin styles + ui-mode styles
const xtermCss = fs.readFileSync("node_modules/@xterm/xterm/css/xterm.css", "utf8");
const pluginCss = fs.readFileSync("styles.css", "utf8");
const uiModeCss = fs.readFileSync("src/ui-mode/styles.css", "utf8");
fs.writeFileSync("styles-out.css", xtermCss + "\n" + pluginCss + "\n" + uiModeCss);
console.log("  styles-out.css  built (@xterm/xterm v6 CSS + plugin styles + ui-mode styles)");
