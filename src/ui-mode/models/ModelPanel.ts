// ModelPanel.ts — 模型管理弹窗面板
// 列出所有模型、切换、添加、编辑、删除

import type { ModelConfig } from './ModelManager';

// ─── 样式注入 ───

const MODEL_PANEL_STYLES = `
/* ModelPanel — 顶栏模型按钮 */
.model-indicator-btn {
  font-size: 11px;
  font-family: var(--font-mono, monospace);
  padding: 2px 8px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-hover);
  color: var(--color-accent);
  cursor: pointer;
  white-space: nowrap;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background 0.15s ease, border-color 0.15s ease;
  line-height: 1.4;
}
.model-indicator-btn:hover {
  background: var(--color-accent-soft);
  border-color: var(--color-accent);
}

/* ModelPanel — 弹窗容器 */
.model-panel-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  z-index: 999;
  background: transparent;
}
.model-panel {
  position: absolute;
  top: 36px;
  right: 4px;
  width: 340px;
  max-height: 460px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.15);
  z-index: 1000;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ModelPanel — 头部 */
.model-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border);
}
.model-panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}
.model-panel-close {
  padding: 2px 6px;
  font-size: 16px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 4px;
}
.model-panel-close:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

/* ModelPanel — 模型列表 */
.model-list {
  flex: 1;
  overflow-y: auto;
  max-height: 300px;
  padding: 4px 0;
}
.model-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  cursor: pointer;
  border-bottom: 1px solid var(--color-border);
  transition: background 0.1s ease;
}
.model-item:hover {
  background: var(--color-surface-hover);
}
.model-item.active {
  background: var(--color-accent-soft);
}
.model-item-info {
  flex: 1;
  min-width: 0;
}
.model-item-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  display: flex;
  align-items: center;
  gap: 6px;
}
.model-item-name .active-badge {
  font-size: 10px;
  color: var(--color-accent);
  font-weight: 400;
}
.model-item-id {
  font-size: 11px;
  font-family: var(--font-mono, monospace);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-item-url {
  font-size: 10px;
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-item-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.1s ease;
}
.model-item:hover .model-item-actions {
  opacity: 1;
}
.model-action-btn {
  padding: 2px 6px;
  font-size: 12px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: 3px;
}
.model-action-btn:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}
.model-action-btn.danger:hover {
  background: var(--color-danger-soft, rgba(220,38,38,0.1));
  color: var(--color-danger, #dc2626);
}

/* ModelPanel — 添加按钮 */
.model-add-bar {
  padding: 8px 14px;
  border-top: 1px solid var(--color-border);
}
.model-add-btn {
  width: 100%;
  padding: 6px;
  font-size: 12px;
  border: 1px dashed var(--color-border);
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}
.model-add-btn:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

/* ModelPanel — 表单 */
.model-form {
  padding: 12px 14px;
  border-top: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.model-form-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: 4px;
}
.model-form-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.model-form-label {
  font-size: 11px;
  color: var(--color-text-muted);
  font-weight: 500;
}
.model-form-input {
  padding: 5px 8px;
  font-size: 12px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-surface);
  color: var(--color-text);
  outline: none;
  font-family: var(--font-mono, monospace);
}
.model-form-input:focus {
  border-color: var(--color-accent);
}
.model-form-input::placeholder {
  color: var(--color-text-muted);
  opacity: 0.6;
}
.model-form-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}
.model-form-save {
  padding: 5px 14px;
  font-size: 12px;
  border: none;
  border-radius: 4px;
  background: var(--color-accent);
  color: #fff;
  cursor: pointer;
  font-weight: 500;
}
.model-form-save:hover {
  opacity: 0.9;
}
.model-form-cancel {
  padding: 5px 14px;
  font-size: 12px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}
.model-form-cancel:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

/* ModelPanel — 空状态 */
.model-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 12px;
}
`;

let stylesInjected = false;

export function injectModelPanelStyles(doc: Document): void {
  if (stylesInjected) return;
  const id = 'ai-terminal-model-panel-styles';
  if (doc.getElementById(id)) { stylesInjected = true; return; }
  const style = doc.createElement('style');
  style.id = id;
  style.textContent = MODEL_PANEL_STYLES;
  doc.head.appendChild(style);
  stylesInjected = true;
}

// ─── ModelPanel ───

export class ModelPanel {
  private overlayEl: HTMLElement | null = null;
  private panelEl: HTMLDivElement | null = null;
  private activeModelName: string;
  private models: ModelConfig[];

  // 回调
  private switchCallback: ((config: ModelConfig) => void) | null = null;
  private saveCallback: ((config: ModelConfig) => void) | null = null;
  private deleteCallback: ((name: string) => void) | null = null;

  constructor() {
    this.activeModelName = '';
    this.models = [];
  }

  setActiveModel(name: string): void {
    this.activeModelName = name;
  }

  getActiveModelName(): string {
    return this.activeModelName;
  }

  onModelSwitch(callback: (config: ModelConfig) => void): void {
    this.switchCallback = callback;
  }

  onModelSave(callback: (config: ModelConfig) => void): void {
    this.saveCallback = callback;
  }

  onModelDelete(callback: (name: string) => void): void {
    this.deleteCallback = callback;
  }

  /** 切换面板显示/隐藏 */
  toggle(parentEl: HTMLElement, models: ModelConfig[]): void {
    if (this.panelEl) {
      this.close();
    } else {
      this.open(parentEl, models);
    }
  }

  /** 打开面板 */
  open(parentEl: HTMLElement, models: ModelConfig[]): void {
    injectModelPanelStyles(parentEl.ownerDocument);
    this.models = models;
    this.close();

    // Overlay
    const overlay = parentEl.createDiv({ cls: 'model-panel-overlay' });
    overlay.addEventListener('click', () => this.close());
    this.overlayEl = overlay;

    // Panel
    const panel = parentEl.createDiv({ cls: 'model-panel' });
    this.panelEl = panel;

    this.renderList(panel);
  }

  /** 关闭面板 */
  close(): void {
    if (this.overlayEl) { this.overlayEl.remove(); this.overlayEl = null; }
    if (this.panelEl) { this.panelEl.remove(); this.panelEl = null; }
  }

  get isOpen(): boolean {
    return this.panelEl !== null;
  }

  // ─── 渲染模型列表 ───

  private renderList(panel: HTMLDivElement): void {
    panel.empty();

    // Header
    const header = panel.createDiv({ cls: 'model-panel-header' });
    header.createSpan({ cls: 'model-panel-title', text: '模型管理' });
    const closeBtn = header.createEl('button', { cls: 'model-panel-close', text: '×' });
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });

    // Model list
    const listEl = panel.createDiv({ cls: 'model-list' });

    if (this.models.length === 0) {
      listEl.createDiv({ cls: 'model-empty', text: '暂无模型配置，点击下方添加' });
    } else {
      for (const model of this.models) {
        this.renderModelItem(listEl, model);
      }
    }

    // Add button
    const addBar = panel.createDiv({ cls: 'model-add-bar' });
    const addBtn = addBar.createEl('button', { cls: 'model-add-btn', text: '+ 添加模型' });
    addBtn.addEventListener('click', () => this.renderForm(panel, null));
  }

  private renderModelItem(parent: HTMLElement, model: ModelConfig): void {
    const isActive = model.name === this.activeModelName;
    const item = parent.createDiv({ cls: `model-item${isActive ? ' active' : ''}` });

    const info = item.createDiv({ cls: 'model-item-info' });
    const nameRow = info.createDiv({ cls: 'model-item-name' });
    nameRow.createSpan({ text: model.name });
    if (isActive) {
      nameRow.createSpan({ cls: 'active-badge', text: '● 使用中' });
    }
    info.createDiv({ cls: 'model-item-id', text: model.ANTHROPIC_MODEL });
    if (model.ANTHROPIC_BASE_URL) {
      info.createDiv({ cls: 'model-item-url', text: model.ANTHROPIC_BASE_URL });
    }

    // Actions
    const actions = item.createDiv({ cls: 'model-item-actions' });
    const editBtn = actions.createEl('button', { cls: 'model-action-btn', text: '编辑' });
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.renderForm(this.panelEl!, model);
    });
    const deleteBtn = actions.createEl('button', { cls: 'model-action-btn danger', text: '删除' });
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm(`确定删除模型 "${model.name}"？`)) {
        this.deleteCallback?.(model.name);
        this.models = this.models.filter(m => m.name !== model.name);
        if (this.activeModelName === model.name) {
          this.activeModelName = '';
        }
        this.renderList(this.panelEl!);
      }
    });

    // Click to switch
    item.addEventListener('click', () => {
      if (model.name !== this.activeModelName) {
        this.activeModelName = model.name;
        this.switchCallback?.(model);
        this.renderList(this.panelEl!);
      }
    });
  }

  // ─── 添加/编辑表单 ───

  private renderForm(panel: HTMLDivElement, existing: ModelConfig | null): void {
    // 移除已有表单
    panel.querySelectorAll('.model-form').forEach(el => el.remove());

    const form = panel.createDiv({ cls: 'model-form' });
    form.createDiv({ cls: 'model-form-title', text: existing ? `编辑模型: ${existing.name}` : '添加新模型' });

    // 名称（编辑时不可改）
    const nameRow = this.createFormField(form, '别名', existing?.name || '', '如 kimi、deepseek-v4');
    const nameInput = nameRow.querySelector('input')!;
    if (existing) nameInput.disabled = true;

    // Model ID
    const modelRow = this.createFormField(form, 'Model ID', existing?.ANTHROPIC_MODEL || '', '如 kimi-k2.6、deepseek-v4-pro');
    const modelInput = modelRow.querySelector('input')!;

    // API Key
    const keyRow = this.createFormField(form, 'API Key', existing?.ANTHROPIC_AUTH_TOKEN || '', 'sk-...');
    const keyInput = keyRow.querySelector('input')!;
    keyInput.type = 'password';

    // Base URL
    const urlRow = this.createFormField(form, 'Base URL', existing?.ANTHROPIC_BASE_URL || '', 'https://api.example.com/anthropic');
    const urlInput = urlRow.querySelector('input')!;

    // Sub-agent Model (optional)
    const subRow = this.createFormField(form, '子代理模型 (可选)', existing?.CLAUDE_CODE_SUBAGENT_MODEL || '', '留空则使用主模型');
    const subInput = subRow.querySelector('input')!;

    // Actions
    const actions = form.createDiv({ cls: 'model-form-actions' });
    const saveBtn = actions.createEl('button', { cls: 'model-form-save', text: existing ? '保存' : '添加' });
    const cancelBtn = actions.createEl('button', { cls: 'model-form-cancel', text: '取消' });

    saveBtn.addEventListener('click', () => {
      const name = nameInput.value.trim();
      const modelId = modelInput.value.trim();
      const apiKey = keyInput.value.trim();
      const baseUrl = urlInput.value.trim();

      if (!name || !modelId || !apiKey || !baseUrl) {
        alert('请填写所有必填字段');
        return;
      }

      const config: ModelConfig = {
        name,
        ANTHROPIC_AUTH_TOKEN: apiKey,
        ANTHROPIC_BASE_URL: baseUrl,
        ANTHROPIC_MODEL: modelId,
        CLAUDE_CODE_SUBAGENT_MODEL: subInput.value.trim() || undefined,
        skipWebFetchPreflight: true,
      };

      this.saveCallback?.(config);

      // 更新列表
      const idx = this.models.findIndex(m => m.name === name);
      if (idx !== -1) {
        this.models[idx] = config;
      } else {
        this.models.push(config);
      }

      this.renderList(panel);
    });

    cancelBtn.addEventListener('click', () => {
      this.renderList(panel);
    });
  }

  private createFormField(parent: HTMLElement, label: string, value: string, placeholder: string): HTMLElement {
    const row = parent.createDiv({ cls: 'model-form-row' });
    row.createSpan({ cls: 'model-form-label', text: label });
    const input = row.createEl('input', {
      cls: 'model-form-input',
      attr: { placeholder },
    }) as HTMLInputElement;
    input.value = value;
    return row;
  }
}
