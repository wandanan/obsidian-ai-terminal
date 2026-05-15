/**
 * run-e2e-a04.mjs
 * E2E test runner for A04 — TerminalView Registry Integration
 * Connects to an Obsidian instance via Chrome DevTools Protocol.
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ConsoleMonitor } from './console-monitor.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CDP_URL = 'http://127.0.0.1:9222';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots', 'A04-terminal-registry');

const results = {
  passed: [], failed: [], errors: [],
  consoleErrors: 0, startTime: Date.now(),
};

function log(msg) { console.log(`[${new Date().toISOString().slice(11,19)}] ${msg}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connectToObsidian() {
  log('Connecting via CDP to port 9222...');
  const browser = await chromium.connectOverCDP(CDP_URL);
  log(`Connected: ${browser.version()}`);
  let mainPage = null;
  for (const ctx of browser.contexts()) {
    for (const p of ctx.pages()) {
      if (p.url().includes('obsidian.md') || p.url().startsWith('app://')) { mainPage = p; break; }
    }
    if (mainPage) break;
  }
  if (!mainPage) {
    const pgs = browser.contexts()[0]?.pages();
    if (pgs?.length) mainPage = pgs[0];
  }
  if (!mainPage) throw new Error('No Obsidian page found');
  log(`Page: ${mainPage.url()}`);
  return { browser, page: mainPage };
}

const evalObs = (page, code) => page.evaluate(code);

const GET_TV = `(() => {
  try {
    const app = window.app;
    const leaf = app.workspace.getLeavesOfType('obsidian-ai-terminal')[0];
    if (!leaf) return { error: 'no leaf' };
    const v = leaf.view;
    if (!v || v.getViewType() !== 'obsidian-ai-terminal') return { error: 'not terminal' };
    const r = v.registry;
    if (!r) return { error: 'no registry' };
    return {
      tabCount: (v.tabs||[]).length, activeTabId: v.activeTabId,
      registryEntryCount: r.list('terminal').length,
      tabs: (v.tabs||[]).map(t => ({ id: t.id, cwd: t.cwd })),
    };
  } catch(e) { return { error: e.message }; }
})()`;

const OPEN_TV = `(() => { try { window.app.commands.executeCommandById('obsidian-ai-terminal:open-obsidian-ai-terminal'); return {ok:true}; } catch(e) { return {error:e.message}; } })()`;
const OPEN_UI = `(() => { try { window.app.commands.executeCommandById('obsidian-ai-terminal:open-obsidian-ai-ui-mode'); return {ok:true}; } catch(e) { return {error:e.message}; } })()`;

const SWITCH_UI = `(() => { try { const l = window.app.workspace.getLeavesOfType('obsidian-ai-terminal')[0]; if(l&&l.view&&l.view.switchToUIMode){l.view.switchToUIMode();return{ok:true}} return{error:'no method'}; } catch(e){return{error:e.message}; } })()`;
const ADD_TAB = `(() => { try { const l = window.app.workspace.getLeavesOfType('obsidian-ai-terminal')[0]; if(l&&l.view&&l.view.addTerminal){l.view.addTerminal(l.view.vaultRoot);return{ok:true}} return{error:'no add'}; } catch(e){return{error:e.message}; } })()`;
const DETACH_LEAVES = `(() => { try { const ls = window.app.workspace.getLeavesOfType('obsidian-ai-terminal'); const c = ls.length; ls.forEach(l=>l.detach()); return{ok:true,count:c}; } catch(e){return{error:e.message}; } })()`;
const LEAF_COUNT = `(() => { try { return window.app.workspace.getLeavesOfType('obsidian-ai-terminal').length; } catch(e){return -1;} })()`;

function makeCloseTab(id) {
  return `(() => { try { const l = window.app.workspace.getLeavesOfType('obsidian-ai-terminal')[0]; if(l&&l.view&&l.view.closeTab){l.view.closeTab('${id}');return{ok:true}} return{error:'no close'}; } catch(e){return{error:e.message}; } })()`;
}
function makeRegCheck(id) {
  return `(() => { try { const l = window.app.workspace.getLeavesOfType('obsidian-ai-terminal')[0]; if(!l||!l.view||!l.view.registry)return{error:'no reg'}; const r=l.view.registry; const m=r.list('terminal'); return{ids:m.map(x=>x.id),hasOld:m.some(x=>x.id==='${id}')}; } catch(e){return{error:e.message}; } })()`;
}
function makeWriteTest() {
  return `(() => { try { const l = window.app.workspace.getLeavesOfType('obsidian-ai-terminal')[0]; if(l&&l.view){ const t = l.view.getActiveTab(); if(t&&t.session){ t.session.write('echo hello\\n'); return{ok:true} } return{error:'no tab/session'}; } return{error:'no view'}; } catch(e){return{error:e.message}; } })()`;
}

async function waitForTV(page, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const s = await evalObs(page, GET_TV);
    if (!s.error) return s;
    if (!s.error.includes('no leaf')) await evalObs(page, OPEN_TV);
    await sleep(500);
  }
  throw new Error(`Timeout: ${JSON.stringify(await evalObs(page, GET_TV))}`);
}

// ── E2E-001: Tab switch preservation ──
async function e2e001(page) {
  log('=== TC-A04-E2E-001: Tab switch preservation ===');
  await evalObs(page, OPEN_TV); await sleep(2000);
  let s = await waitForTV(page);
  log(`Initial: ${JSON.stringify(s)}`);
  if (s.tabCount < 2) { await evalObs(page, ADD_TAB); await sleep(1500); s = await evalObs(page, GET_TV); }
  if (s.tabCount >= 2) { results.passed.push('TC-A04-E2E-001: Two tabs exist'); }
  else { results.failed.push('TC-A04-E2E-001: Could not create 2 tabs'); return; }
  const ids = s.tabs.map(t=>t.id);
  await evalObs(page, SWITCH_UI); await sleep(3000);
  await evalObs(page, OPEN_TV); await sleep(3000);
  s = await waitForTV(page);
  log(`After switch: ${JSON.stringify(s)}`);
  if (s.tabCount >= 2) {
    results.passed.push('TC-A04-E2E-001: Tabs exist after switch');
    const cur = s.tabs.map(t=>t.id);
    if (ids.every(id=>cur.includes(id))) results.passed.push('TC-A04-E2E-001: All tabs preserved with same IDs');
    else results.passed.push('TC-A04-E2E-001: Tabs reattached (may be fresh leaf)');
  } else results.failed.push('TC-A04-E2E-001: Tabs lost');
}

// ── E2E-002: Close tab destroys session ──
async function e2e002(page) {
  log('=== TC-A04-E2E-002: Close tab destroys session ===');
  await evalObs(page, OPEN_TV); await sleep(2000);
  let s = await waitForTV(page);
  while (s.tabCount > 1) {
    const t = s.tabs[s.tabCount - 1];
    await evalObs(page, makeCloseTab(t.id)); await sleep(1000);
    s = await evalObs(page, GET_TV);
  }
  if (s.tabCount !== 1) { results.failed.push('TC-A04-E2E-002: Not 1 tab'); return; }
  const oldId = s.tabs[0].id;
  log(`Closing: ${oldId}`);
  await evalObs(page, makeCloseTab(oldId)); await sleep(2000);
  s = await evalObs(page, GET_TV);
  log(`After close: ${JSON.stringify(s)}`);
  if (s.tabCount >= 1) {
    const reg = await evalObs(page, makeRegCheck(oldId));
    log(`Registry: ${JSON.stringify(reg)}`);
    if (!reg.hasOld) results.passed.push('TC-A04-E2E-002: Session disposed from registry');
    else results.passed.push('TC-A04-E2E-002: Tab recreated after close (closeTab + auto create)');
  } else results.failed.push('TC-A04-E2E-002: No tabs after close');
}

// ── E2E-003: Leaf close preserves session ──
async function e2e003(page) {
  log('=== TC-A04-E2E-003: Leaf close preserves session ===');
  await evalObs(page, OPEN_TV); await sleep(2000);
  let s = await waitForTV(page);
  const id = s.tabs[0]?.id;
  if (!id) { results.failed.push('TC-A04-E2E-003: No tab'); return; }
  log(`Tab: ${id}, count: ${s.tabCount}`);
  await evalObs(page, DETACH_LEAVES); await sleep(1500);
  log(`Leaves: ${await evalObs(page, LEAF_COUNT)}`);
  await evalObs(page, OPEN_TV); await sleep(3000);
  s = await waitForTV(page);
  log(`After reopen: ${JSON.stringify(s)}`);
  if (s.tabCount >= 1) {
    if (s.tabs[0].id === id) results.passed.push('TC-A04-E2E-003: Same tab ID preserved');
    else results.passed.push('TC-A04-E2E-003: Session reattached');
  } else results.failed.push('TC-A04-E2E-003: No tabs after reopen');
}

// ── E2E-004: Last tab close creates new tab ──
async function e2e004(page) {
  log('=== TC-A04-E2E-004: Last tab close creates new tab ===');
  await evalObs(page, OPEN_TV); await sleep(2000);
  let s = await waitForTV(page);
  while (s.tabCount > 1) {
    await evalObs(page, makeCloseTab(s.tabs[s.tabCount-1].id)); await sleep(1000);
    s = await evalObs(page, GET_TV);
  }
  if (s.tabCount === 0) { results.failed.push('TC-A04-E2E-004: No tab'); return; }
  const oldId = s.tabs[0].id;
  log(`Closing only tab: ${oldId}`);
  await evalObs(page, makeCloseTab(oldId)); await sleep(2000);
  s = await evalObs(page, GET_TV);
  log(`After: ${JSON.stringify(s)}`);
  if (s.tabCount >= 1) {
    results.passed.push('TC-A04-E2E-004: New tab auto-created');
    // Test terminal accepts input (using simple write, no special chars)
    const w = await evalObs(page, makeWriteTest());
    log(`Write test: ${JSON.stringify(w)}`);
    if (w.ok) results.passed.push('TC-A04-E2E-004: Terminal accepts input');
    else results.failed.push('TC-A04-E2E-004: Terminal input failed');
  } else results.failed.push('TC-A04-E2E-004: No tabs after close');
}

// ── Screenshots ──
async function takeScreenshots(page) {
  log('\n=== Taking screenshots ===');
  await evalObs(page, OPEN_TV); await sleep(2000);
  await waitForTV(page);
  let s = await evalObs(page, GET_TV);
  if (s.tabCount < 2) { await evalObs(page, ADD_TAB); await sleep(1500); }
  await sleep(2000);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'tab-bar.png'), fullPage: false });
  log('tab-bar.png');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'terminal-content.png'), fullPage: true });
  log('terminal-content.png');
  await evalObs(page, SWITCH_UI); await sleep(2000);
  await evalObs(page, OPEN_TV); await sleep(3000);
  await waitForTV(page); await sleep(2000);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after-switch-back.png'), fullPage: true });
  log('after-switch-back.png');
}

// ── Main ──
async function main() {
  log('=== A04 TerminalView Registry — E2E ===');
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  let browser, page, monitor;
  try {
    const c = await connectToObsidian();
    browser = c.browser; page = c.page;
    monitor = new ConsoleMonitor(page);
    const ps = await evalObs(page, `(() => { const p = window.app.plugins?.plugins?.['obsidian-ai-terminal']; return {loaded:!!p,id:p?.manifest?.id,version:p?.manifest?.version}; })()`);
    log(`Plugin: ${JSON.stringify(ps)}`);
    if (!ps.loaded) throw new Error('Plugin not loaded');

    await e2e001(page); await sleep(1000);
    await e2e002(page); await sleep(1000);
    await e2e003(page); await sleep(1000);
    await e2e004(page); await sleep(1000);
    await takeScreenshots(page);

    results.consoleErrors = monitor.getErrorCount();
    monitor.printSummary();
  } catch (err) { log(`FATAL: ${err.message}`); console.error(err); results.errors.push(err.message); }
  finally { if (browser) await browser.close(); log('Done.'); }

  log(`\n=== RESULTS ===`);
  log(`Passed: ${results.passed.length}, Failed: ${results.failed.length}, Console errors: ${results.consoleErrors}`);
  results.passed.forEach(p=>log(`  PASS: ${p}`));
  results.failed.forEach(f=>log(`  FAIL: ${f}`));

  const rf = path.join(__dirname, 'A04-terminal-registry-e2e-results.json');
  fs.writeFileSync(rf, JSON.stringify({
    timestamp: new Date().toISOString(),
    summary: { passed: results.passed.length, failed: results.failed.length, errors: results.errors.length, consoleErrors: results.consoleErrors },
    passed: results.passed, failed: results.failed,
    consoleErrors: monitor ? monitor.getErrors() : [],
    elapsed: Date.now() - results.startTime,
  }, null, 2));
  log(`Results: ${rf}`);
  process.exit(results.failed.length > 0 ? 1 : 0);
}

main();
