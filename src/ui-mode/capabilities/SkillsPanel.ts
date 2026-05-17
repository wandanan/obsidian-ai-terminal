// capabilities/SkillsPanel.ts — 技能面板组件

import type { SkillDef } from './types';

// ─── 预设技能数据 ───

export const DEFAULT_SKILLS: SkillDef[] = [
  {
    id: 'writing',
    name: '写作辅助',
    description: '深度小说创作、润色、续写',
    enabled: true,
    tags: ['写作', '润色'],
    command: '/skill activate writing',
  },
  {
    id: 'code-review',
    name: '代码审查',
    description: '代码审查、重构建议',
    enabled: false,
    tags: ['代码', '审查'],
    command: '/skill activate code-review',
  },
  {
    id: 'research',
    name: '研究助手',
    description: '知识库交叉检索、文献分析',
    enabled: true,
    tags: ['研究', '检索'],
    command: '/skill activate research',
  },
];

// ─── 样式注入 ───

const SKILLS_PANEL_STYLES = `
/* SkillsPanel — toggle switch */
.cap-toggle-switch {
  position: relative;
  display: inline-block;
  width: 34px;
  height: 18px;
  flex-shrink: 0;
}

.cap-toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.cap-toggle-slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background-color: var(--color-surface-hover);
  border-radius: 18px;
  transition: background-color 200ms ease, transform 200ms ease;
}

.cap-toggle-slider::before {
  content: '';
  position: absolute;
  height: 14px;
  width: 14px;
  left: 2px;
  bottom: 2px;
  background-color: var(--color-text-muted);
  border-radius: 50%;
  transition: transform 200ms var(--ease-spring), background-color 200ms ease;
}

.cap-toggle-switch input:checked + .cap-toggle-slider {
  background-color: var(--color-accent-soft);
}

.cap-toggle-switch input:checked + .cap-toggle-slider::before {
  transform: translateX(16px);
  background-color: var(--color-accent);
}

.cap-toggle-switch input:focus-visible + .cap-toggle-slider {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

/* SkillsPanel — skill item */
.cap-skill-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-sm);
  transition: background-color 150ms ease;
}

.cap-skill-item:hover {
  background-color: var(--color-surface-hover);
}

.cap-skill-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.cap-skill-name {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--color-text);
  line-height: var(--leading-tight);
}

.cap-skill-desc {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  line-height: var(--leading-normal);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.cap-skill-meta {
  display: flex;
  gap: 4px;
  font-size: 10px;
  color: var(--color-text-muted);
  opacity: 0.7;
}

.cap-skill-tools {
  font-family: var(--font-mono, monospace);
}

.cap-skill-body {
  margin-top: 4px;
  padding: 6px 8px;
  background: var(--color-surface-hover);
  border-radius: 4px;
  font-size: 11px;
  font-family: var(--font-mono, monospace);
  white-space: pre-wrap;
  max-height: 120px;
  overflow-y: auto;
  color: var(--color-text-secondary);
  line-height: 1.4;
}

.cap-skill-expand-btn, .cap-skill-collapse-btn {
  font-size: 10px;
  padding: 1px 6px;
  border: none;
  background: transparent;
  color: var(--color-accent);
  cursor: pointer;
  margin-top: 2px;
}
.cap-skill-expand-btn:hover, .cap-skill-collapse-btn:hover {
  text-decoration: underline;
}

/* SkillsPanel — full page */
.cap-skills-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.cap-skills-header {
  font-family: var(--font-heading);
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  color: var(--color-text);
  padding: var(--space-sm) var(--space-md);
  border-bottom: 1px solid var(--color-border);
  margin-bottom: var(--space-xs);
}

/* SkillsPanel — popup */
.cap-skills-popup {
  flex-direction: column;
  width: var(--cap-popup-width, 260px);
  max-height: var(--cap-popup-max-height, 280px);
  overflow-y: auto;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
  padding: var(--space-xs) 0;
}

.cap-skills-popup .cap-skills-popup-header {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  color: var(--color-text-secondary);
  padding: var(--space-xs) var(--space-md);
  margin-bottom: var(--space-xs);
}
`;

let stylesInjected = false;

function injectStyles(doc: Document): void {
  if (stylesInjected) return;
  const id = 'ai-terminal-skills-panel-styles';
  const existing = doc.getElementById(id);
  if (existing) {
    stylesInjected = true;
    return;
  }
  const style = doc.createElement('style');
  style.id = id;
  style.textContent = SKILLS_PANEL_STYLES;
  doc.head.appendChild(style);
  stylesInjected = true;
}

// ─── SkillsPanel ───

export class SkillsPanel {
  private containerEl: HTMLDivElement;
  private skills: SkillDef[];
  private expandedId: string | null;
  private toggleCallback: ((id: string, enabled: boolean) => void) | null;

  constructor(containerEl: HTMLDivElement) {
    this.containerEl = containerEl;
    this.skills = [];
    this.expandedId = null;
    this.toggleCallback = null;
  }

  /** 注册 toggle 回调 */
  onToggle(callback: (id: string, enabled: boolean) => void): void {
    this.toggleCallback = callback;
  }

  /** 渲染完整技能列表（独立页面模式） */
  render(skills: SkillDef[]): void {
    injectStyles(this.containerEl.ownerDocument);
    this.skills = skills;
    this.containerEl.empty();

    const panel = this.containerEl.createDiv({ cls: 'cap-skills-panel' });
    panel.createDiv({ cls: 'cap-skills-header', text: '技能库' });

    for (const skill of skills) {
      this.renderSkillItem(panel, skill);
    }
  }

  /** 渲染弹窗模式（窄版） */
  renderPopup(popupEl: HTMLDivElement, skills: SkillDef[]): void {
    injectStyles(popupEl.ownerDocument);
    this.skills = skills;
    popupEl.empty();

    const wrapper = popupEl.createDiv({ cls: 'cap-skills-popup' });
    wrapper.createDiv({ cls: 'cap-skills-popup-header', text: '技能库' });

    for (const skill of skills) {
      this.renderSkillItem(wrapper, skill);
    }
  }

  // ─── 内部方法 ───

  private renderSkillItem(parent: HTMLElement, skill: SkillDef): void {
    const item = parent.createDiv({ cls: 'cap-skill-item' });
    item.setAttribute('data-skill-id', skill.id);
    // 描述作为 tooltip
    if (skill.description) item.title = skill.description.replace(/\n/g, " ");

    // Toggle switch
    const toggleLabel = item.createEl('label', { cls: 'cap-toggle-switch' });
    const checkbox = toggleLabel.createEl('input', { type: 'checkbox' });
    checkbox.checked = skill.enabled;
    toggleLabel.createSpan({ cls: 'cap-toggle-slider' });

    checkbox.addEventListener('change', () => {
      const newEnabled = checkbox.checked;
      const idx = this.skills.findIndex(s => s.id === skill.id);
      if (idx !== -1) this.skills[idx].enabled = newEnabled;
      if (this.toggleCallback) this.toggleCallback(skill.id, newEnabled);
    });

    // 仅显示技能名
    item.createSpan({ cls: 'cap-skill-name', text: skill.name });
  }
}
