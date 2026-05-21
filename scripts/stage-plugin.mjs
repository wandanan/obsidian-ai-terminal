import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const stageRoot = path.join(projectRoot, "stage");
const pluginRoot = path.join(stageRoot, "obsidian-ai-terminal");

function resetDirectory(targetPath) {
  fs.rmSync(targetPath, { recursive: true, force: true });
  fs.mkdirSync(targetPath, { recursive: true });
}

const distRoot = path.join(projectRoot, "dist");

function copyDistFile(filename) {
  fs.copyFileSync(path.join(distRoot, filename), path.join(pluginRoot, filename));
}
function copyRootFile(filename) {
  fs.copyFileSync(path.join(projectRoot, filename), path.join(pluginRoot, filename));
}
function copyNodeModule(srcRel, dstRel) {
  fs.cpSync(path.join(projectRoot, srcRel), path.join(pluginRoot, dstRel), { recursive: true });
}

resetDirectory(pluginRoot);
fs.mkdirSync(path.join(pluginRoot, "node_modules"), { recursive: true });

copyDistFile("main.js");
copyRootFile("manifest.json");
copyDistFile("styles-out.css");
fs.renameSync(path.join(pluginRoot, "styles-out.css"), path.join(pluginRoot, "styles.css"));
copyDistFile("pty-bridge.js");
copyDistFile("sdk-worker.js");
copyNodeModule("node_modules/node-pty", "node_modules/node-pty");

console.log(`Staged plugin at: ${pluginRoot}`);

// Copy Anthropic SDK native binary packages (required by @anthropic-ai/claude-agent-sdk at runtime)
const sdkNativePackages = [
  "@anthropic-ai/claude-agent-sdk-win32-x64",
  "@anthropic-ai/claude-agent-sdk-win32-arm64",
  "@anthropic-ai/claude-agent-sdk-darwin-x64",
  "@anthropic-ai/claude-agent-sdk-darwin-arm64",
  "@anthropic-ai/claude-agent-sdk-linux-x64",
  "@anthropic-ai/claude-agent-sdk-linux-arm64",
];
for (const pkgName of sdkNativePackages) {
  const srcPkg = path.join(projectRoot, "node_modules", pkgName);
  const dstPkg = path.join(pluginRoot, "node_modules", pkgName);
  if (fs.existsSync(srcPkg)) {
    fs.mkdirSync(dstPkg, { recursive: true });
    fs.cpSync(srcPkg, dstPkg, { recursive: true });
    console.log(`  copied native binary package: ${pkgName}`);
  }
}

// Determine possible vault roots: parent of project, or project itself
const possibleVaultRoots = [
  path.resolve(projectRoot, ".."),   // project is inside vault
];

function syncToVault(vaultRoot) {
  const obsidianPluginDir = path.join(vaultRoot, ".obsidian", "plugins", "obsidian-ai-terminal");
  fs.mkdirSync(obsidianPluginDir, { recursive: true });

  // Copy everything except node_modules (native modules may be locked by running plugin)
  // 先删目标文件避免 Windows 文件锁导致覆写失败
  for (const entry of fs.readdirSync(pluginRoot)) {
    if (entry === "node_modules") continue;
    const dst = path.join(obsidianPluginDir, entry);
    try { fs.rmSync(dst, { recursive: true, force: true }); } catch { }
    fs.cpSync(path.join(pluginRoot, entry), dst, { recursive: true, force: true });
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

  // Sync Anthropic SDK native binary packages
  const sdkModulesDir = path.join(pluginRoot, "node_modules", "@anthropic-ai");
  const obsidianSdkModulesDir = path.join(obsidianPluginDir, "node_modules", "@anthropic-ai");
  if (fs.existsSync(sdkModulesDir)) {
    fs.mkdirSync(obsidianSdkModulesDir, { recursive: true });
    for (const entry of fs.readdirSync(sdkModulesDir)) {
      if (entry.startsWith("claude-agent-sdk-")) {
        const dstPkg = path.join(obsidianSdkModulesDir, entry);
        fs.mkdirSync(dstPkg, { recursive: true });
        syncDir(path.join(sdkModulesDir, entry), dstPkg);
        console.log(`  synced native binary package to Obsidian: ${entry}`);
      }
    }
  }

  console.log(`Synced to Obsidian vault: ${obsidianPluginDir}`);
  return obsidianPluginDir;
}

for (const vaultRoot of possibleVaultRoots) {
  syncToVault(vaultRoot);
}
