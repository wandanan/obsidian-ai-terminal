// Screenshot Obsidian UI Mode plugin — actual rendering
import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CDP_URL = 'http://127.0.0.1:9222';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const log = msg => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);

async function main() {
  log('Connecting to Obsidian via CDP...');
  const browser = await chromium.connectOverCDP(CDP_URL);
  log(`Connected: ${browser.version()}`);

  // Find Obsidian main page
  let mainPage = null;
  for (const ctx of browser.contexts()) {
    for (const p of ctx.pages()) {
      const url = p.url();
      if (url.includes('obsidian.md') || url.startsWith('app://')) {
        mainPage = p;
        log(`Found Obsidian page: ${url}`);
        break;
      }
    }
    if (mainPage) break;
  }
  if (!mainPage) {
    // Fallback to first page
    const pages = browser.contexts()[0]?.pages() || [];
    mainPage = pages[0];
    log(`Fallback page: ${mainPage?.url()}`);
  }
  if (!mainPage) throw new Error('No Obsidian page found');

  await mainPage.waitForTimeout(2000);

  // Check if UI Mode view is open
  const hasUIView = await mainPage.evaluate(() => {
    const el = document.querySelector('.ai-terminal-ui-mode');
    return !!el;
  });
  log(`UI Mode view found: ${hasUIView}`);

  if (!hasUIView) {
    log('Opening UI Mode view...');
    // Try to trigger UI mode via workspace
    await mainPage.evaluate(() => {
      const workspace = app?.workspace;
      if (workspace) {
        // Try to reveal UI mode leaf
        const leaves = workspace.getLeavesOfType('ai-terminal-ui-mode');
        if (leaves.length > 0) {
          workspace.revealLeaf(leaves[0]);
        } else {
          // Create new leaf
          const rightLeaf = workspace.getRightLeaf(false);
          if (rightLeaf) {
            rightLeaf.setViewState({ type: 'ai-terminal-ui-mode' });
            workspace.revealLeaf(rightLeaf);
          }
        }
      }
    });
    await mainPage.waitForTimeout(2000);
  }

  // Take full screenshot of the UI Mode view
  const uiEl = await mainPage.$('.ai-terminal-ui-mode');
  if (uiEl) {
    await uiEl.screenshot({ path: path.join(SCREENSHOT_DIR, 'obsidian-ui-mode.png') });
    log('✅ obsidian-ui-mode.png captured');

    // Check bounding box for proper sizing
    const box = await uiEl.boundingBox();
    log(`UI Mode bounding box: ${JSON.stringify(box)}`);
  }

  // Take full page screenshot as backup
  await mainPage.screenshot({
    path: path.join(SCREENSHOT_DIR, 'obsidian-full.png'),
    fullPage: false,
  });
  log('✅ obsidian-full.png captured');

  // Analyze the DOM structure of the UI Mode
  const domSummary = await mainPage.evaluate(() => {
    const ui = document.querySelector('.ai-terminal-ui-mode');
    if (!ui) return 'NO_UI_MODE_VIEW';

    const describe = (el, depth = 0) => {
      const prefix = '  '.repeat(depth);
      const cls = el.className || '(no-class)';
      const tag = el.tagName.toLowerCase();
      const text = el.textContent?.substring(0, 40) || '';
      return `${prefix}${tag}.${cls.replace(/ /g, '.')} "${text}"`;
    };

    const lines = [];
    // List direct children of ui-mode
    for (const child of ui.children) {
      lines.push(describe(child, 0));
      for (const sub of child.children.slice(0, 3)) {
        lines.push(describe(sub, 1));
      }
    }
    return lines.join('\n');
  });
  log(`\nDOM Structure:\n${domSummary}`);

  await browser.close();
  log('Done. Screenshots in: ' + SCREENSHOT_DIR);
}

main().catch(err => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
