// SlashCommandMenu.ts — 斜杠命令菜单组件

import type { SlashCommandDef } from '../claude-types';

// ─── 预设命令 ───

const DEFAULT_SLASH_COMMANDS: SlashCommandDef[] = [
  { id: "compact", label: "compact", description: "压缩上下文，释放窗口空间", category: "system" },
  { id: "context", label: "context", description: "查看当前上下文使用情况", category: "system" },
  { id: "clear", label: "clear", description: "清空对话历史", category: "system" },
  { id: "cost", label: "cost", description: "查看当前会话费用", category: "system" },
  { id: "help", label: "help", description: "显示帮助信息", category: "system" },
  { id: "config", label: "config", description: "配置设置", category: "system" },
];

// ─── 内联样式（临时方案，待 C11 集成时迁移至 ui-styles.ts） ───

const STYLES: Record<string, string> = {
  container: [
    'position: absolute',
    'bottom: 100%',
    'left: var(--space-md, 12px)',
    'width: var(--menu-width, 280px)',
    'max-height: var(--menu-max-height, 240px)',
    'overflow-y: auto',
    'background: var(--color-surface, #292524)',
    'border: 1px solid var(--color-border, rgba(245,240,235,0.08))',
    'border-radius: var(--radius-md, 8px)',
    'box-shadow: 0 4px 20px rgba(0,0,0,0.3)',
    'z-index: 100',
    'display: none',
    'flex-direction: column',
    'padding: var(--space-xs, 4px) 0',
  ].join('; '),
  containerVisible: 'flex',
  item: [
    'display: flex',
    'align-items: center',
    'gap: var(--space-sm, 8px)',
    'padding: var(--space-sm, 8px) var(--space-md, 12px)',
    'cursor: pointer',
    'transition: background 0.1s ease',
  ].join('; '),
  itemHighlighted: 'background: var(--color-accent-soft, rgba(201,100,66,0.1))',
  itemLabel: [
    'font-family: var(--font-mono, monospace)',
    'font-size: var(--text-sm, 0.75rem)',
    'font-weight: var(--weight-semibold, 600)',
    'color: var(--color-accent, #c96442)',
    'white-space: nowrap',
  ].join('; '),
  itemDesc: [
    'font-size: var(--text-xs, 0.625rem)',
    'color: var(--color-text-muted, #78716c)',
    'overflow: hidden',
    'text-overflow: ellipsis',
    'white-space: nowrap',
  ].join('; '),
  emptyHint: [
    'padding: var(--space-sm, 8px) var(--space-md, 12px)',
    'font-size: var(--text-xs, 0.625rem)',
    'color: var(--color-text-muted, #78716c)',
    'text-align: center',
    'font-style: italic',
  ].join('; '),
};

// ─── SlashCommandMenu ───

export class SlashCommandMenu {
  private containerEl: HTMLDivElement;
  private menuEl: HTMLDivElement;
  private items: SlashCommandDef[];
  private filteredItems: SlashCommandDef[];
  private highlightedIndex: number;
  private isOpen: boolean;
  private selectCallback: ((cmd: SlashCommandDef) => void) | null;

  constructor(parentEl: HTMLElement) {
    this.items = [...DEFAULT_SLASH_COMMANDS];
    this.filteredItems = [];
    this.highlightedIndex = 0;
    this.isOpen = false;
    this.selectCallback = null;

    // 外层容器
    this.containerEl = parentEl.createDiv({ cls: 'input-menu' });
    this.containerEl.setAttribute('style', STYLES.container);

    // 菜单列表
    this.menuEl = this.containerEl.createDiv({ cls: 'input-menu-list' });
  }

  /** 打开菜单，显示所有或过滤后的命令 */
  open(query: string): void {
    this.isOpen = true;
    this.containerEl.style.display = STYLES.containerVisible;
    this.filter(query);
  }

  /** 关闭菜单 */
  close(): void {
    this.isOpen = false;
    this.containerEl.style.display = 'none';
    this.highlightedIndex = 0;
  }

  /** 过滤命令列表（根据 query 匹配 label 或 description） */
  filter(query: string): void {
    // 去掉前导 /
    const keyword = query.replace(/^\//, '').toLowerCase().trim();

    if (keyword.length === 0) {
      this.filteredItems = [...this.items];
    } else {
      this.filteredItems = this.items.filter(cmd => {
        const label = cmd.label.toLowerCase();
        const desc = cmd.description.toLowerCase();
        return label.includes(keyword) || desc.includes(keyword);
      });
    }

    // Auto-close if no matches — don't block Enter for unrecognized commands
    if (this.filteredItems.length === 0) {
      this.close();
      return;
    }

    // 重置高亮到第一项
    this.highlightedIndex = 0;
    this.render();
  }

  /** 高亮上一项（不循环） */
  moveUp(): void {
    if (this.highlightedIndex > 0) {
      this.highlightedIndex--;
      this.render();
    }
  }

  /** 高亮下一项 */
  moveDown(): void {
    if (this.highlightedIndex < this.filteredItems.length - 1) {
      this.highlightedIndex++;
      this.render();
    }
  }

  /** 选中当前高亮项，返回命令定义 */
  selectCurrent(): SlashCommandDef | null {
    if (this.filteredItems.length === 0) {
      this.close();
      return null;
    }
    const cmd = this.filteredItems[this.highlightedIndex] ?? null;
    if (cmd && this.selectCallback) {
      this.selectCallback(cmd);
    }
    this.close();
    return cmd;
  }

  /** 注册选中回调 */
  onItemSelected(callback: (cmd: SlashCommandDef) => void): void {
    this.selectCallback = callback;
  }

  /** Add commands dynamically (e.g., from SDK init event). */
  addCommands(commands: SlashCommandDef[]): void {
    for (const cmd of commands) {
      if (!this.items.find((i) => i.id === cmd.id)) {
        this.items.push(cmd);
      }
    }
  }

  /** 菜单是否打开 */
  get visible(): boolean {
    return this.isOpen;
  }

  // ─── 私有方法 ───

  private render(): void {
    this.menuEl.empty();

    if (this.filteredItems.length === 0) {
      const hint = this.menuEl.createDiv({ cls: 'input-menu-empty' });
      hint.setAttribute('style', STYLES.emptyHint);
      hint.textContent = '无匹配命令';
      return;
    }

    for (let i = 0; i < this.filteredItems.length; i++) {
      const cmd = this.filteredItems[i];
      const item = this.menuEl.createDiv({ cls: 'menu-item' });
      const isHighlighted = i === this.highlightedIndex;
      item.setAttribute('style', isHighlighted ? `${STYLES.item}; ${STYLES.itemHighlighted}` : STYLES.item);

      const label = item.createSpan({ cls: 'menu-item-label' });
      label.setAttribute('style', STYLES.itemLabel);
      label.textContent = cmd.label;

      const desc = item.createSpan({ cls: 'menu-item-desc' });
      desc.setAttribute('style', STYLES.itemDesc);
      desc.textContent = cmd.description;

      // 鼠标悬停高亮
      item.addEventListener('mouseenter', () => {
        this.highlightedIndex = i;
        this.render();
      });

      // 鼠标点击选中
      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.highlightedIndex = i;
        this.selectCurrent();
      });
    }
  }
}
