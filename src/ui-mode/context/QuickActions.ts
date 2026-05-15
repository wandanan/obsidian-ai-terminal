// QuickActions.ts — Context-aware quick action buttons for the chat UI

import type { NoteContext, QuickActionDef } from '../claude-types';

// ─── Preset quick actions ───

const QUICK_ACTIONS: QuickActionDef[] = [
  // code — auto-attach current file as @mention for context
  { id: 'explain', label: '解释代码', prompt: '请解释这段代码的功能', noteTypes: ['code'] },
  { id: 'refactor', label: '重构建议', prompt: '请给出重构建议', noteTypes: ['code'] },
  { id: 'comment', label: '添加注释', prompt: '请为这段代码添加注释', noteTypes: ['code'] },
  { id: 'test', label: '写测试', prompt: '请为这个函数编写测试', noteTypes: ['code'] },
  { id: 'docs', label: '生成文档', prompt: '请为这段代码生成文档', noteTypes: ['code'] },
  // graph
  { id: 'relations', label: '关联分析', prompt: '请分析当前图谱中的关联关系', noteTypes: ['graph'] },
  { id: 'concept-map', label: '概念图生成', prompt: '请基于当前笔记生成概念图', noteTypes: ['graph'] },
  // empty
  { id: 'brainstorm', label: '头脑风暴', prompt: '请帮我头脑风暴关于这个主题的想法', noteTypes: ['empty'] },
  { id: 'template', label: '模板生成', prompt: '请为这个笔记生成一个模板', noteTypes: ['empty'] },
];

// Badge icon SVGs per note type
const BADGE_ICONS: Record<string, string> = {
  code: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  graph: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/></svg>`,
  empty: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>`,
};

const BADGE_LABELS: Record<string, string> = {
  code: '代码',
  graph: '图谱',
  empty: '空笔记',
};

export class QuickActions {
  private containerEl: HTMLDivElement;
  private badgeEl: HTMLDivElement;
  private actionRowEl: HTMLDivElement;
  private currentType: string | null = null;
  private actionCallback: ((action: QuickActionDef) => void) | null = null;

  constructor(containerEl: HTMLDivElement) {
    this.containerEl = containerEl;

    // Build badge element
    this.badgeEl = containerEl.createDiv({ cls: 'note-type-badge' });
    this.badgeEl.createSpan({ cls: 'badge-icon' });
    this.badgeEl.createSpan({ cls: 'badge-label' });

    // Build action row
    this.actionRowEl = containerEl.createDiv({ cls: 'action-row' });

    // Initially hidden
    containerEl.style.display = 'none';
  }

  /** Update the quick actions when the note context changes */
  update(noteContext: NoteContext | null): void {
    if (!noteContext) {
      this.containerEl.style.display = 'none';
      this.currentType = null;
      return;
    }

    // Skip if type hasn't changed (avoid flicker)
    if (noteContext.type === this.currentType) {
      return;
    }

    this.currentType = noteContext.type;
    this.containerEl.style.display = '';

    // Update badge
    const iconEl = this.badgeEl.querySelector('.badge-icon');
    const labelEl = this.badgeEl.querySelector('.badge-label');
    if (iconEl) iconEl.innerHTML = BADGE_ICONS[noteContext.type];
    if (labelEl) labelEl.textContent = BADGE_LABELS[noteContext.type];

    // Update action buttons
    this.actionRowEl.empty();
    const actions = QUICK_ACTIONS.filter(a => a.noteTypes.includes(noteContext.type));
    for (const action of actions) {
      const btn = this.actionRowEl.createEl('button', {
        cls: 'action-btn',
        text: action.label,
      });
      btn.addEventListener('click', () => this.handleActionClick(btn, action));
    }
  }

  /** Register a callback for action button clicks */
  onAction(callback: (action: QuickActionDef) => void): void {
    this.actionCallback = callback;
  }

  private handleActionClick(btn: HTMLButtonElement, action: QuickActionDef): void {
    // Enter loading state
    btn.addClass('loading');
    btn.disabled = true;

    // Notify callback
    if (this.actionCallback) {
      this.actionCallback(action);
    }

    // Restore after 1.2s
    setTimeout(() => {
      btn.removeClass('loading');
      btn.disabled = false;
    }, 1200);
  }
}
