import esbuild from "esbuild";
import fs from "node:fs";
import process from "node:process";

const production = process.argv[2] === "production";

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
  logLevel: "info"
});

// Copy the PTY bridge script to the output directory
fs.copyFileSync("src/pty-bridge.js", "pty-bridge.js");
console.log("  pty-bridge.js  copied");

// Build styles.css: concatenate xterm.css + plugin styles + ui-mode styles
const xtermCss = fs.readFileSync("node_modules/@xterm/xterm/css/xterm.css", "utf8");
const pluginCss = fs.readFileSync("styles.css", "utf8");
const uiModeCss = fs.readFileSync("src/ui-mode/styles.css", "utf8");
fs.writeFileSync("styles-out.css", xtermCss + "\n" + pluginCss + "\n" + uiModeCss);
console.log("  styles-out.css  built (@xterm/xterm v6 CSS + plugin styles + ui-mode styles)");
