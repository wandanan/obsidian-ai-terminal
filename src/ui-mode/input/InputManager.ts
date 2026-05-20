// InputManager.ts — Input zone coordinator for UI Mode
// Manages textarea, send button, mention chips, and triggers for
// SlashCommandMenu (/) and AtFileMenu (@).

import type { FileMention, SlashCommandDef } from '../claude-types';
import type { App } from 'obsidian';
import { SlashCommandMenu } from './SlashCommandMenu';
import { AtFileMenu } from './AtFileMenu';

// ─── Public types ───

export interface InputCallbacks {
  onSend: (text: string, mentions: FileMention[]) => void;
  onSlashCommand: (cmd: SlashCommandDef) => void;
  onEscape: () => void;  // Escape pressed with no menu open — used to close capability popups
  onAbort: () => void;   // Stop button clicked or Escape during processing
}

// ─── Inline styles (temporary, to be migrated in C11) ───

const S = {
  inputZone: [
    'position: relative',
    'display: flex',
    'flex-direction: column',
    'gap: 0',
    'padding: var(--space-sm, 8px) var(--space-md, 12px)',
    'border-top: 1px solid var(--color-border)',
  ].join('; '),

  mentionChips: [
    'display: none',
    'flex-wrap: wrap',
    'gap: var(--space-xs, 4px)',
    'padding: var(--space-xs, 4px) 0',
  ].join('; '),

  mentionChip: [
    'display: inline-flex',
    'align-items: center',
    'gap: 2px',
    'padding: 2px var(--space-xs, 4px)',
    'background: var(--color-accent-soft)',
    'border: 1px solid var(--color-accent)',
    'border-radius: var(--radius-sm, 4px)',
    'font-size: var(--text-xs, 0.625rem)',
    'color: var(--color-accent)',
    'cursor: default',
  ].join('; '),

  mentionChipRemove: [
    'cursor: pointer',
    'opacity: 0.7',
    'margin-left: 2px',
  ].join('; '),

  inputBar: [
    'display: flex',
    'align-items: flex-end',
    'gap: var(--space-sm, 8px)',
  ].join('; '),

  textarea: [
    'flex: 1',
    'resize: none',
    'border: 1px solid var(--color-border)',
    'border-radius: var(--radius-md, 8px)',
    'background: var(--color-surface)',
    'color: var(--color-text)',
    'padding: var(--space-sm, 8px)',
    'font-size: var(--text-sm, 0.75rem)',
    'font-family: var(--font-body, sans-serif)',
    'line-height: 1.5',
    'min-height: 36px',
    'max-height: 120px',
    'outline: none',
    'transition: border-color 0.15s ease, box-shadow 0.15s ease',
  ].join('; '),

  textareaFocus: [
    'border-color: var(--color-accent)',
    'box-shadow: 0 0 0 1px var(--color-accent)',
  ].join('; '),

  sendBtn: [
    'flex-shrink: 0',
    'width: 36px',
    'height: 36px',
    'border: none',
    'border-radius: var(--radius-md, 8px)',
    'background: var(--color-accent)',
    'color: #fff',
    'cursor: pointer',
    'display: flex',
    'align-items: center',
    'justify-content: center',
    'transition: opacity 0.15s ease, background 0.15s ease',
    'padding: 0',
  ].join('; '),

  sendBtnDisabled: [
    'opacity: 0.4',
    'cursor: default',
    'pointer-events: none',
  ].join('; '),

  sendIcon: [
    'width: 18px',
    'height: 18px',
  ].join('; '),
};

// Arrow-up SVG for the send button
const SEND_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`;

// ─── InputManager ───

export class InputManager {
  private containerEl!: HTMLDivElement;    // .input-zone
  private inputEl!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;
  private mentionChipsEl!: HTMLDivElement;
  private slashMenu!: SlashCommandMenu;
  private atMenu!: AtFileMenu;
  private mentions: FileMention[];
  private callbacks: InputCallbacks;
  private abortController: AbortController;
  private isInStopMode: boolean = false;

  constructor(container: HTMLDivElement, app: App, callbacks: InputCallbacks) {
    this.containerEl = container;
    this.callbacks = callbacks;
    this.mentions = [];
    this.abortController = new AbortController();

    // Build DOM
    this.buildDOM();

    // Instantiate menus (they create their own containerEl appended to input-zone)
    this.slashMenu = new SlashCommandMenu(this.containerEl);
    this.atMenu = new AtFileMenu(this.containerEl, app);

    // Register menu callbacks
    this.registerMenuCallbacks();

    // Bind event listeners
    this.bindEvents();
  }

  /** Register additional slash commands (e.g., from SDK init). */
  registerSlashCommands(commands: SlashCommandDef[]): void {
    this.slashMenu.addCommands(commands);
  }

  // ─── DOM construction ───

  private buildDOM(): void {
    this.containerEl.setAttribute('style', S.inputZone);
    this.containerEl.addClass('input-zone');

    // Mention chips area (hidden until a mention exists)
    this.mentionChipsEl = this.containerEl.createDiv({ cls: 'input-mentions' });
    this.mentionChipsEl.setAttribute('style', S.mentionChips);

    // Input bar
    const inputBar = this.containerEl.createDiv({ cls: 'input-bar' });
    inputBar.setAttribute('style', S.inputBar);

    // Textarea
    this.inputEl = inputBar.createEl('textarea', {
      cls: 'input-field',
      attr: {
        placeholder: "输入 '/' 唤出快捷指令，'@' 引用文件...",
        rows: '1',
      },
    });
    this.inputEl.setAttribute('style', S.textarea);

    // Send button
    this.sendBtn = inputBar.createEl('button', { cls: 'send-btn' });
    this.sendBtn.setAttribute('style', S.sendBtn + '; ' + S.sendBtnDisabled);
    this.sendBtn.innerHTML = SEND_SVG;
    this.sendBtn.setAttribute('aria-label', '发送');
  }

  // ─── Menu callback registration ───

  private registerMenuCallbacks(): void {
    // Slash command selected
    this.slashMenu.onItemSelected((cmd: SlashCommandDef) => {
      this.inputEl.value = cmd.label + ' ';
      this.inputEl.focus();
      this.inputEl.setSelectionRange(this.inputEl.value.length, this.inputEl.value.length);
      this.updateSendButton();
      this.callbacks.onSlashCommand(cmd);
    });

    // At-file selected
    this.atMenu.onItemSelected((file: { path: string; name: string }) => {
      // Remove the @query from the input
      const text = this.inputEl.value;
      const atIndex = text.lastIndexOf('@');
      if (atIndex >= 0) {
        this.inputEl.value = text.substring(0, atIndex);
      }

      // Add mention chip (deduplicate by path)
      const mention: FileMention = { path: file.path, name: file.name };
      if (!this.mentions.find(m => m.path === file.path)) {
        this.mentions.push(mention);
        this.renderMentionChip(mention);
      }

      this.inputEl.focus();
      this.updateSendButton();
    });
  }

  // ─── Event binding ───

  private bindEvents(): void {
    const opts: AddEventListenerOptions = { signal: this.abortController.signal };

    this.inputEl.addEventListener('input', () => this.handleInput(), opts);
    this.inputEl.addEventListener('keydown', (e) => this.handleKeydown(e), opts);

    // Focus/blur border glow
    this.inputEl.addEventListener('focus', () => {
      this.inputEl.setAttribute('style', S.textarea + '; ' + S.textareaFocus);
    }, opts);
    this.inputEl.addEventListener('blur', () => {
      this.inputEl.setAttribute('style', S.textarea);
      // Close menus on blur (with small delay so click events can fire first)
      setTimeout(() => this.closeAllMenus(), 150);
    }, opts);

    // Send button click — in stop mode, abort; otherwise send
    this.sendBtn.addEventListener('click', () => {
      if (this.isInStopMode) {
        this.callbacks.onAbort();
      } else {
        this.send();
      }
    }, opts);

    // Click outside closes menus
    document.addEventListener('click', (e) => {
      if (!this.containerEl.contains(e.target as Node)) {
        this.closeAllMenus();
      }
    }, opts);
  }

  // ─── Input handling ───

  private handleInput(): void {
    const text = this.inputEl.value;
    const cursorPos = this.inputEl.selectionStart;

    // Auto-resize textarea
    this.inputEl.style.height = 'auto';
    this.inputEl.style.height = Math.min(this.inputEl.scrollHeight, 120) + 'px';

    // Text before cursor for trigger detection
    const beforeCursor = text.substring(0, cursorPos);

    // Detect / trigger — at cursor position or start of text
    const slashIndex = beforeCursor.lastIndexOf('/');
    if (slashIndex >= 0) {
      const charBefore = slashIndex > 0 ? text[slashIndex - 1] : ' ';
      if (charBefore === ' ' || charBefore === '\n' || slashIndex === 0) {
        const query = beforeCursor.substring(slashIndex + 1);
        if (!query.includes(' ')) {
          this.atMenu.close();
          this.slashMenu.open(query);
          this.updateSendButton();
          return;
        }
      }
    }

    // Detect @ trigger
    const atIndex = beforeCursor.lastIndexOf('@');
    if (atIndex >= 0) {
      const charBefore = atIndex > 0 ? text[atIndex - 1] : ' ';
      if (charBefore === ' ' || charBefore === '\n' || atIndex === 0) {
        const query = beforeCursor.substring(atIndex + 1);
        if (!query.includes(' ') && !query.includes('\n')) {
          this.slashMenu.close();
          this.atMenu.open(query);
          this.updateSendButton();
          return;
        }
      }
    }

    // No trigger — close all menus
    this.closeAllMenus();
    this.updateSendButton();
  }

  // ─── Keyboard handling ───

  private handleKeydown(e: KeyboardEvent): void {
    // When a menu is open, delegate navigation
    if (this.slashMenu.visible || this.atMenu.visible) {
      const menu = this.slashMenu.visible ? this.slashMenu : this.atMenu;
      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          menu.moveUp();
          break;
        case 'ArrowDown':
          e.preventDefault();
          menu.moveDown();
          break;
        case 'Tab':
        case 'Enter':
          e.preventDefault();
          menu.selectCurrent();
          break;
        case 'Escape':
          e.preventDefault();
          this.closeAllMenus();
          break;
      }
      return;
    }

    // Menu closed: Enter sends, Escape closes popups or aborts, Shift+Enter inserts newline
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.send();
    } else if (e.key === 'Escape') {
      if (this.isInStopMode) {
        this.callbacks.onAbort();
      } else {
        this.callbacks.onEscape();
      }
    }
  }

  // ─── Send ───

  send(): void {
    const text = this.inputEl.value.trim();
    if (!text && this.mentions.length === 0) return;

    this.callbacks.onSend(text, [...this.mentions]);

    // Clear
    this.inputEl.value = '';
    this.inputEl.style.height = 'auto';
    this.clearMentions();
    this.closeAllMenus();
    this.updateSendButton();
  }

  // ─── Element accessors (for UIModeView integration) ───

  get inputElement(): HTMLTextAreaElement { return this.inputEl; }
  get sendButton(): HTMLButtonElement { return this.sendBtn; }

  /** Set send button to "stop" mode (shows stop icon/text) */
  setStopMode(isStop: boolean): void {
    this.isInStopMode = isStop;
    if (isStop) {
      this.sendBtn.innerHTML = '⏹';
      this.sendBtn.addClass('stop');
      this.sendBtn.setAttribute('style', S.sendBtn);
      this.sendBtn.removeClass('disabled');
    } else {
      this.sendBtn.innerHTML = SEND_SVG;
      this.sendBtn.removeClass('stop');
      this.updateSendButton();
    }
  }

  /** Enable/disable send button externally */
  setSendEnabled(enabled: boolean): void {
    if (enabled) {
      this.sendBtn.setAttribute('style', S.sendBtn);
      this.sendBtn.removeClass('disabled');
    } else {
      this.sendBtn.setAttribute('style', S.sendBtn + '; ' + S.sendBtnDisabled);
      this.sendBtn.addClass('disabled');
    }
  }

  /** Focus the input textarea */
  focus(): void {
    this.inputEl.focus();
  }

  /** Update the working directory for @ file references */
  setCwd(cwd: string): void {
    this.atMenu.setCwd(cwd);
  }

  // ─── Menu management ───

  closeAllMenus(): void {
    this.slashMenu.close();
    this.atMenu.close();
  }

  // ─── Mentions ───

  getMentions(): FileMention[] {
    return [...this.mentions];
  }

  clearMentions(): void {
    this.mentions = [];
    this.mentionChipsEl.empty();
    this.mentionChipsEl.style.display = 'none';
  }

  // ─── Mention chip rendering ───

  private renderMentionChip(mention: FileMention): void {
    this.mentionChipsEl.style.display = 'flex';

    const chip = this.mentionChipsEl.createSpan({ cls: 'mention-chip' });
    chip.setAttribute('style', S.mentionChip);
    chip.createSpan({ text: mention.name });

    const removeBtn = chip.createSpan({ cls: 'mention-chip-remove', text: ' ×' });
    removeBtn.setAttribute('style', S.mentionChipRemove);
    removeBtn.addEventListener('click', () => {
      this.mentions = this.mentions.filter(m => m.path !== mention.path);
      chip.remove();
      if (this.mentions.length === 0) {
        this.mentionChipsEl.style.display = 'none';
      }
      this.updateSendButton();
    });
  }

  // ─── Send button state ───

  private updateSendButton(): void {
    // Don't override stop mode styling
    if (this.isInStopMode) return;
    const hasContent = this.inputEl.value.trim().length > 0 || this.mentions.length > 0;
    if (hasContent) {
      this.sendBtn.setAttribute('style', S.sendBtn);
      this.sendBtn.removeClass('disabled');
    } else {
      this.sendBtn.setAttribute('style', S.sendBtn + '; ' + S.sendBtnDisabled);
      this.sendBtn.addClass('disabled');
    }
  }

  // ─── Cleanup ───

  dispose(): void {
    this.abortController.abort();
    this.containerEl.empty();
  }
}
