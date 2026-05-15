import { chromium } from 'playwright';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts()[0].pages()[0];

// Reload
await page.reload();
await page.waitForTimeout(5000);

// Try full page screenshot instead of element
await page.screenshot({
  path: 'D:/standard_workspace/products_dev/fl_work/obsidian-ai-terminal/test-reports/screenshots/obsidian-final.png',
  clip: { x: 1240, y: 48, width: 467, height: 900 }
});
console.log('✅ Final captured');
await browser.close();
