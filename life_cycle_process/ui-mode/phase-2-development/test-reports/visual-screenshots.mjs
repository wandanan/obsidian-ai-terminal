// Visual screenshot verification — prototype vs design spec
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const prototypeDir = path.resolve(__dirname, '../life_cycle_process/ui-mode/phase-1-design/prototype');
const screenshotsDir = path.resolve(__dirname, 'screenshots');

fs.mkdirSync(screenshotsDir, { recursive: true });

const pages = [
  '01-chat-mode.html',
  '03-terminal-mode.html',
  '04-capabilities-panel.html',
  '05-workflows-panel.html',
  '06-memory-panel.html',
  '07-context-actions.html',
];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 480, height: 800 },
  deviceScaleFactor: 2,
});

let pass = 0;
let fail = 0;

for (const pageFile of pages) {
  const page = await context.newPage();
  const filePath = path.join(prototypeDir, pageFile);
  const fileUrl = `file:///${filePath.replace(/\\/g, '/')}`;

  try {
    await page.goto(fileUrl, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const name = pageFile.replace('.html', '');
    const screenshotPath = path.join(screenshotsDir, `${name}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`✅ ${pageFile} → ${name}.png`);
    pass++;
  } catch (err) {
    console.log(`❌ ${pageFile}: ${err.message}`);
    fail++;
  }
  await page.close();
}

// Also capture dark/light comparison
const page = await context.newPage();
const chatPath = path.join(prototypeDir, '01-chat-mode.html').replace(/\\/g, '/');
await page.goto(`file:///${chatPath}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);

// Dark mode shot
await page.screenshot({ path: path.join(screenshotsDir, '01-chat-dark.png'), fullPage: true });
console.log('✅ Dark mode screenshot');

// Light mode shot — toggle theme
await page.click('.theme-toggle');
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(screenshotsDir, '01-chat-light.png'), fullPage: true });
console.log('✅ Light mode screenshot');
pass += 2;

await page.close();
await browser.close();

console.log(`\n📸 ${pass} screenshots saved to ${screenshotsDir}`);
