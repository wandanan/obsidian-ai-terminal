import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const stageRoot = path.join(projectRoot, "stage");
const pluginRoot = path.join(stageRoot, "obsidian-ai-terminal");

function resetDirectory(targetPath) {
  fs.rmSync(targetPath, { recursive: true, force: true });
  fs.mkdirSync(targetPath, { recursive: true });
}

function copyFile(relativePath) {
  fs.copyFileSync(
    path.join(projectRoot, relativePath),
    path.join(pluginRoot, relativePath)
  );
}

function copyDirectory(sourceRelativePath, destinationRelativePath) {
  fs.cpSync(
    path.join(projectRoot, sourceRelativePath),
    path.join(pluginRoot, destinationRelativePath),
    { recursive: true }
  );
}

resetDirectory(pluginRoot);
fs.mkdirSync(path.join(pluginRoot, "node_modules"), { recursive: true });

copyFile("main.js");
copyFile("manifest.json");
copyFile("styles-out.css");
fs.renameSync(path.join(pluginRoot, "styles-out.css"), path.join(pluginRoot, "styles.css"));
copyFile("pty-bridge.js");
copyDirectory("node_modules/node-pty", "node_modules/node-pty");

console.log(`Staged plugin at: ${pluginRoot}`);

// Sync to Obsidian plugins directory
const vaultRoot = path.resolve(projectRoot, "../..");
const obsidianPluginDir = path.join(vaultRoot, ".obsidian", "plugins", "obsidian-ai-terminal");

if (fs.existsSync(obsidianPluginDir)) {
  // Copy everything except node_modules (native modules may be locked by running plugin)
  for (const entry of fs.readdirSync(pluginRoot)) {
    if (entry === "node_modules") continue;
    fs.cpSync(path.join(pluginRoot, entry), path.join(obsidianPluginDir, entry), { recursive: true, force: true });
  }
  // Sync node_modules/node-pty (skip locked native files gracefully)
  const ptySrc = path.join(pluginRoot, "node_modules", "node-pty");
  const ptyDst = path.join(obsidianPluginDir, "node_modules", "node-pty");
  fs.mkdirSync(ptyDst, { recursive: true });
  function syncDir(src, dst) {
    for (const entry of fs.readdirSync(src)) {
      const srcPath = path.join(src, entry);
      const dstPath = path.join(dst, entry);
      const stat = fs.statSync(srcPath);
      if (stat.isDirectory()) {
        fs.mkdirSync(dstPath, { recursive: true });
        syncDir(srcPath, dstPath);
      } else {
        try { fs.copyFileSync(srcPath, dstPath); } catch { /* skip locked native files */ }
      }
    }
  }
  syncDir(ptySrc, ptyDst);
  console.log(`Synced to Obsidian: ${obsidianPluginDir}`);
} else {
  console.log(`Obsidian plugin dir not found: ${obsidianPluginDir} (skipped sync)`);
}
