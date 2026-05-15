// WorkflowsPanel.ts — 工作流面板（弹窗模式）

import type { WorkflowDef } from './types';

/** 预设工作流数据 */
export const DEFAULT_WORKFLOWS: WorkflowDef[] = [
  {
    id: 'iterate-draft',
    name: '迭代草稿',
    description: '多轮对话迭代优化文稿',
    steps: 3,
    tags: ['写作', '迭代'],
    commands: ['/skill activate writing', '续写', '润色'],
  },
  {
    id: 'code-refactor',
    name: '代码重构',
    description: '分析→建议→执行→验证',
    steps: 5,
    tags: ['代码', '重构'],
    commands: ['/skill activate code-review', '分析代码', '给出建议', '执行重构', '验证结果'],
  },
  {
    id: 'doc-gen',
    name: '文档生成',
    description: '从代码生成文档',
    steps: 2,
    tags: ['文档', '生成'],
    commands: ['分析代码结构', '生成文档'],
  },
];

/** 工作流面板 — 弹窗模式 */
export class WorkflowsPanel {
  private containerEl: HTMLDivElement;
  private workflows: WorkflowDef[];
  private triggerCallback: ((id: string) => void) | null;

  constructor(containerEl: HTMLDivElement) {
    this.containerEl = containerEl;
    this.workflows = DEFAULT_WORKFLOWS;
    this.triggerCallback = null;
  }

  /** 注册触发回调 */
  onTrigger(callback: (id: string) => void): void {
    this.triggerCallback = callback;
  }

  /** 渲染到主容器（独立页面模式） */
  render(workflows: WorkflowDef[]): void {
    this.workflows = workflows;
    this.containerEl.empty();
    this.containerEl.addClass('ui-workflows-panel');

    for (const wf of workflows) {
      this.renderWorkflowItem(this.containerEl, wf);
    }
  }

  /** 渲染到弹窗容器 */
  renderPopup(popupEl: HTMLDivElement, workflows: WorkflowDef[]): void {
    this.workflows = workflows;
    popupEl.empty();
    popupEl.addClass('ui-workflows-popup');

    for (const wf of workflows) {
      this.renderWorkflowItem(popupEl, wf);
    }
  }

  /** 渲染单个工作流项 */
  private renderWorkflowItem(parent: HTMLElement, wf: WorkflowDef): void {
    const item = parent.createDiv({ cls: 'ui-workflow-item' });
    item.setAttribute('data-workflow-id', wf.id);

    const nameEl = item.createDiv({ cls: 'ui-workflow-name' });
    nameEl.textContent = wf.name;

    const metaEl = item.createDiv({ cls: 'ui-workflow-meta' });
    const descEl = metaEl.createSpan({ cls: 'ui-workflow-desc' });
    descEl.textContent = wf.description;
    const stepsEl = metaEl.createSpan({ cls: 'ui-workflow-steps' });
    stepsEl.textContent = `${wf.steps} 步`;

    item.addEventListener('click', () => {
      if (this.triggerCallback) {
        this.triggerCallback(wf.id);
      }
    });
  }
}
