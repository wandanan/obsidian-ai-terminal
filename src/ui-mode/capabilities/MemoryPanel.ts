// MemoryPanel.ts — 记忆管理面板（标签云 + 搜索 + 添加/删除）

import type { MemoryEntry } from './types';

// ─── Category display names ───

const CATEGORY_LABELS: Record<MemoryEntry['category'], string> = {
  preference: '用户偏好',
  context: '项目上下文',
  feedback: '反馈记录',
};

const CATEGORY_ORDER: MemoryEntry['category'][] = ['preference', 'context', 'feedback'];

// ─── Default preset memory entries ───

export const DEFAULT_MEMORY: MemoryEntry[] = [
  { id: 'm1', category: 'preference', label: '中文回复' },
  { id: 'm2', category: 'preference', label: '代码风格: 简洁' },
  { id: 'm3', category: 'context', label: '项目: obsidian-ai-terminal' },
  { id: 'm4', category: 'feedback', label: '偏好结构化输出' },
];

// ─── MemoryPanel class ───

export class MemoryPanel {
  private containerEl: HTMLDivElement;
  private entries: MemoryEntry[] = [];
  private searchQuery: string = '';
  private addCallback: ((label: string) => void) | null = null;
  private removeCallback: ((id: string) => void) | null = null;

  // Cached DOM refs for efficient re-render
  private searchInput: HTMLInputElement | null = null;
  private categoryEls: Map<MemoryEntry['category'], HTMLDivElement> = new Map();
  private tagEls: Map<string, HTMLSpanElement> = new Map();
  private addInput: HTMLInputElement | null = null;

  constructor(containerEl: HTMLDivElement) {
    this.containerEl = containerEl;
  }

  // ─── Public API ───

  /** Render into the main container (full-page mode) */
  render(entries: MemoryEntry[]): void {
    this.entries = entries.length > 0 ? entries : [...DEFAULT_MEMORY];
    this.containerEl.empty();
    this.renderContent(this.containerEl);
  }

  /** Render into a popup element (popup mode) */
  renderPopup(popupEl: HTMLDivElement, entries: MemoryEntry[]): void {
    this.entries = entries.length > 0 ? entries : [...DEFAULT_MEMORY];
    popupEl.empty();
    this.renderContent(popupEl);
  }

  /** Register callback for adding a new memory entry */
  onAdd(callback: (label: string) => void): void {
    this.addCallback = callback;
  }

  /** Register callback for removing a memory entry */
  onRemove(callback: (id: string) => void): void {
    this.removeCallback = callback;
  }

  // ─── Internal rendering ───

  private renderContent(root: HTMLElement): void {
    // Search box
    const searchDiv = root.createDiv({ cls: 'memory-search' });
    this.searchInput = searchDiv.createEl('input', {
      type: 'text',
      placeholder: '搜索标签...',
      cls: 'memory-search-input',
    });
    this.searchInput.addEventListener('input', () => {
      this.searchQuery = this.searchInput!.value.trim();
      this.applyFilter();
    });

    // Category groups
    this.categoryEls.clear();
    this.tagEls.clear();

    for (const cat of CATEGORY_ORDER) {
      const catDiv = root.createDiv({ cls: 'memory-category' });
      catDiv.dataset.category = cat;
      this.categoryEls.set(cat, catDiv);

      const label = catDiv.createDiv({ cls: 'category-label', text: CATEGORY_LABELS[cat] });
      label.style.fontFamily = 'var(--font-mono)';
      label.style.fontSize = 'var(--text-xs)';
      label.style.color = 'var(--color-text-muted)';
      label.style.marginBottom = 'var(--space-xs)';

      const tagCloud = catDiv.createDiv({ cls: 'tag-cloud' });

      // Render tags for this category
      const catEntries = this.entries.filter(e => e.category === cat);
      for (const entry of catEntries) {
        const tag = this.createTagEl(entry);
        tagCloud.appendChild(tag);
      }
    }

    // Add row
    const addRow = root.createDiv({ cls: 'add-row' });
    addRow.style.display = 'flex';
    addRow.style.gap = 'var(--space-xs)';
    addRow.style.marginTop = 'var(--space-sm)';

    this.addInput = addRow.createEl('input', {
      type: 'text',
      placeholder: '添加新标签...',
      cls: 'memory-add-input',
    });
    this.addInput.style.flex = '1';
    this.addInput.style.background = 'var(--color-surface-hover)';
    this.addInput.style.border = '1px solid var(--color-border)';
    this.addInput.style.borderRadius = 'var(--radius-sm)';
    this.addInput.style.padding = '2px var(--space-xs)';
    this.addInput.style.fontSize = 'var(--text-sm)';
    this.addInput.style.color = 'var(--color-text)';

    const addBtn = addRow.createEl('button', { cls: 'add-btn', text: '添加' });
    addBtn.style.background = 'var(--color-accent-soft)';
    addBtn.style.border = '1px solid rgba(201, 100, 66, 0.3)';
    addBtn.style.borderRadius = 'var(--radius-sm)';
    addBtn.style.color = 'var(--color-accent)';
    addBtn.style.cursor = 'pointer';
    addBtn.style.fontSize = 'var(--text-sm)';
    addBtn.style.padding = '2px var(--space-sm)';

    // Add interactions
    addBtn.addEventListener('click', () => this.handleAdd());
    this.addInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleAdd();
      }
    });
  }

  private createTagEl(entry: MemoryEntry): HTMLSpanElement {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.dataset.entryId = entry.id;
    tag.style.display = 'inline-flex';
    tag.style.alignItems = 'center';
    tag.style.gap = '2px';
    tag.style.background = 'var(--color-accent-soft)';
    tag.style.border = '1px solid rgba(201, 100, 66, 0.3)';
    tag.style.borderRadius = 'var(--radius-sm)';
    tag.style.padding = '1px var(--space-xs)';
    tag.style.fontSize = 'var(--text-xs)';
    tag.style.fontFamily = 'var(--font-mono)';
    tag.style.color = 'var(--color-text)';
    tag.style.margin = '2px';

    const labelSpan = tag.createSpan({ cls: 'tag-label', text: entry.label });

    const removeSpan = tag.createSpan({ cls: 'tag-remove', text: '×' });
    removeSpan.style.cursor = 'pointer';
    removeSpan.style.color = 'var(--color-text-muted)';
    removeSpan.style.marginLeft = '2px';
    removeSpan.style.fontSize = 'var(--text-sm)';
    removeSpan.style.lineHeight = '1';

    removeSpan.addEventListener('mouseenter', () => {
      removeSpan.style.color = 'var(--color-accent)';
    });
    removeSpan.addEventListener('mouseleave', () => {
      removeSpan.style.color = 'var(--color-text-muted)';
    });

    removeSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.removeCallback) {
        this.removeCallback(entry.id);
      }
      // Remove from local state and DOM
      this.entries = this.entries.filter(en => en.id !== entry.id);
      tag.remove();
    });

    this.tagEls.set(entry.id, tag);
    return tag;
  }

  private handleAdd(): void {
    if (!this.addInput) return;
    const label = this.addInput.value.trim();
    if (!label) return; // Empty input protection
    if (this.addCallback) {
      this.addCallback(label);
    }
    this.addInput.value = '';
  }

  private applyFilter(): void {
    const query = this.searchQuery.toLowerCase();
    for (const [id, tagEl] of this.tagEls) {
      const entry = this.entries.find(e => e.id === id);
      if (!entry) continue;
      const matches = query === '' || entry.label.toLowerCase().includes(query);
      tagEl.style.display = matches ? '' : 'none';
    }
  }
}
