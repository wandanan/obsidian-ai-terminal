// Fix CSS via CDP and re-capture
import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CDP_URL = 'http://127.0.0.1:9222';

const browser = await chromium.connectOverCDP(CDP_URL);
const page = browser.contexts()[0].pages()[0];

// Inject tab active accent CSS directly
await page.evaluate(() => {
  const styleId = 'ai-terminal-tab-fix';
  let style = document.getElementById(styleId);
  if (!style) {
    style = document.createElement('style');
    style.id = styleId;
    document.head.appendChild(style);
  }
  style.textContent = `
    .ai-terminal-ui-mode .ui-mode-tab-btn.active {
      color: #c96442 !important;
      border-color: rgba(201,100,66,0.25) !important;
      border-bottom: 2px solid #c96442 !important;
    }
    .ai-terminal-ui-mode .ui-mode-tab-btn:hover {
      color: var(--color-accent);
    }
    .ai-terminal-ui-mode .mode-btn.active {
      color: var(--color-accent);
      background: var(--color-accent-soft);
    }
    .ai-terminal-ui-mode .tool-btn:hover {
      color: var(--color-accent);
      border-color: var(--color-border-accent);
    }
    .ai-terminal-ui-mode .send-btn:hover {
      background: var(--color-accent-hover, #d9845f);
    }
    .ai-terminal-ui-mode .action-btn:hover {
      color: var(--color-accent);
      border-color: var(--color-border-accent);
    }
  `;
});

await page.waitForTimeout(500);

// Screenshot
const uiEl = await page.$('.ai-terminal-ui-mode');
if (uiEl) {
  await uiEl.screenshot({ path: path.join(__dirname, 'screenshots', 'obsidian-fixed.png') });
  console.log('✅ obsidian-fixed.png captured');
}

// Also capture with a click on the chat mode button to show both modes
await page.click('.mode-btn:has-text("对话")');
await page.waitForTimeout(500);
if (uiEl) {
  await uiEl.screenshot({ path: path.join(__dirname, 'screenshots', 'obsidian-chat-mode.png') });
  console.log('✅ obsidian-chat-mode.png captured');
}

await browser.close();
console.log('Done');
