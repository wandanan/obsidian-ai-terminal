/**
 * console-monitor.mjs
 * Captures browser console output from a CDP-connected page.
 * Used by E2E test scripts to detect errors.
 */
import { chromium } from 'playwright';

export class ConsoleMonitor {
  constructor(page) {
    this.page = page;
    this.errors = [];
    this.warnings = [];
    this.allMessages = [];
    this._setup();
  }

  _setup() {
    this.page.on('console', (msg) => {
      const entry = {
        type: msg.type(),
        text: msg.text(),
        timestamp: Date.now(),
      };
      this.allMessages.push(entry);
      if (msg.type() === 'error') {
        this.errors.push(entry);
      } else if (msg.type() === 'warning') {
        this.warnings.push(entry);
      }
    });

    this.page.on('pageerror', (err) => {
      const entry = {
        type: 'pageerror',
        text: err.message,
        stack: err.stack,
        timestamp: Date.now(),
      };
      this.errors.push(entry);
      this.allMessages.push(entry);
    });
  }

  getErrorCount() {
    return this.errors.length;
  }

  getErrors() {
    return this.errors;
  }

  getAllMessages() {
    return this.allMessages;
  }

  hasErrors() {
    return this.errors.length > 0;
  }

  printSummary() {
    console.log(`\n[ConsoleMonitor] Summary:`);
    console.log(`  Total messages: ${this.allMessages.length}`);
    console.log(`  Errors: ${this.errors.length}`);
    console.log(`  Warnings: ${this.warnings.length}`);
    if (this.errors.length > 0) {
      console.log(`  Error details:`);
      for (const err of this.errors) {
        console.log(`    - [${err.type}] ${err.text}`);
        if (err.stack) {
          console.log(`      ${err.stack.split('\n')[0]}`);
        }
      }
    }
  }
}
