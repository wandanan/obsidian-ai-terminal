import { App, PluginSettingTab, Setting } from "obsidian";
import { ModelManager } from "./ui-mode/models/ModelManager";
import type { ModelConfig } from "./ui-mode/models/ModelManager";

export interface ConversationMeta {
  id: string;
  title: string;
  cwd: string;
  firstMessage: string;
  createdAt: number;
  lastActivityAt: number;
  turnCount: number;
}

export interface AIPluginSettings {
  defaultMode: 'terminal' | 'ui';
  preferredTool: string;
  permissionMode: 'manual' | 'auto';
  terminalCwd: string;
  uiCwd: string;
  activeModelName: string;
}

export const DEFAULT_SETTINGS: AIPluginSettings = {
  defaultMode: 'terminal',
  preferredTool: 'claude',
  permissionMode: 'auto',
  terminalCwd: '',
  uiCwd: '',
  activeModelName: '',
};

export class AISettingTab extends PluginSettingTab {
  plugin: { settings: AIPluginSettings; saveSettings: () => Promise<void> };
  private modelManager: ModelManager;

  constructor(app: App, plugin: { settings: AIPluginSettings; saveSettings: () => Promise<void> }) {
    super(app, plugin as any);
    this.plugin = plugin;
    const homeDir = process.env.HOME || process.env.USERPROFILE || '';
    this.modelManager = new ModelManager(homeDir);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'AI Terminal Settings' });

    // ─── General Settings ───

    new Setting(containerEl)
      .setName('Default Mode')
      .setDesc('Choose which mode opens when clicking the ribbon icon')
      .addDropdown(dropdown =>
        dropdown
          .addOption('terminal', 'Terminal Mode')
          .addOption('ui', 'UI Mode (Chat)')
          .setValue(this.plugin.settings.defaultMode)
          .onChange(async (value) => {
            this.plugin.settings.defaultMode = value as 'terminal' | 'ui';
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Permission Mode')
      .setDesc('Manual: approve each tool call. Auto: bypass permissions (uses claude --permission-mode bypass)')
      .addDropdown(dropdown =>
        dropdown
          .addOption('auto', 'Auto (Bypass)')
          .addOption('manual', 'Manual (Approve each)')
          .setValue(this.plugin.settings.permissionMode)
          .onChange(async (value) => {
            this.plugin.settings.permissionMode = value as 'manual' | 'auto';
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Preferred AI Tool')
      .setDesc('Used for UI mode display name')
      .addText(text =>
        text
          .setPlaceholder('claude')
          .setValue(this.plugin.settings.preferredTool)
          .onChange(async (value) => {
            this.plugin.settings.preferredTool = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Terminal working directory')
      .setDesc('Default working directory for new terminal tabs')
      .addText(text =>
        text
          .setPlaceholder('Vault root')
          .setValue(this.plugin.settings.terminalCwd)
          .onChange(async (value) => {
            this.plugin.settings.terminalCwd = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('UI Chat working directory')
      .setDesc('Default working directory for new UI chat tabs')
      .addText(text =>
        text
          .setPlaceholder('Vault root')
          .setValue(this.plugin.settings.uiCwd)
          .onChange(async (value) => {
            this.plugin.settings.uiCwd = value;
            await this.plugin.saveSettings();
          })
      );

    // ─── Model Management ───

    try {
      containerEl.createEl('h2', { text: '模型管理' });
      containerEl.createEl('p', {
        text: '配置和切换 AI 模型。配置文件存储在 ~/.claude/models/，与 cc_start 共享。',
        cls: 'setting-item-description',
      });

      this.renderModelSection(containerEl);
    } catch (e) {
      console.error('[AI Terminal] Model management section error:', e);
      containerEl.createEl('p', {
        text: `模型管理加载失败: ${e instanceof Error ? e.message : String(e)}`,
        cls: 'setting-item-description',
      });
    }
  }

  private renderModelSection(containerEl: HTMLElement): void {
    const models = this.modelManager.listModels();
    const activeName = this.plugin.settings.activeModelName;

    // Active model selector
    const selectorSetting = new Setting(containerEl)
      .setName('当前模型')
      .setDesc('选择新会话使用的模型');

    selectorSetting.addDropdown(dropdown => {
      dropdown.addOption('', '默认（不覆盖）');
      for (const m of models) {
        dropdown.addOption(m.name, `${m.name} — ${m.ANTHROPIC_MODEL}`);
      }
      dropdown.setValue(activeName);
      dropdown.onChange(async (value) => {
        this.plugin.settings.activeModelName = value;
        await this.plugin.saveSettings();
      });
    });

    // Model list
    const listDiv = containerEl.createDiv();
    listDiv.style.marginTop = '16px';

    if (models.length === 0) {
      listDiv.createEl('p', {
        text: '暂无模型配置。点击下方添加。',
        cls: 'setting-item-description',
      });
    }

    for (const model of models) {
      this.renderModelItem(listDiv, model, activeName);
    }

    // Add model button
    const addDiv = containerEl.createDiv();
    addDiv.style.marginTop = '12px';
    const addBtn = addDiv.createEl('button', { text: '+ 添加新模型' });
    addBtn.style.padding = '6px 16px';
    addBtn.style.fontSize = '13px';
    addBtn.style.cursor = 'pointer';
    addBtn.addEventListener('click', () => {
      this.renderModelForm(containerEl, null);
    });
  }

  private renderModelItem(parent: HTMLElement, model: ModelConfig, activeName: string): void {
    const isActive = model.name === activeName;
    const setting = new Setting(parent);
    setting.setName(`${model.name}${isActive ? ' ✓ 使用中' : ''}`);
    setting.setDesc(`${model.ANTHROPIC_MODEL} | ${model.ANTHROPIC_BASE_URL}`);

    setting.addButton(btn => {
      btn.setButtonText('编辑');
      btn.onClick(() => {
        this.renderModelForm(parent.closest('.vertical-tab-content') || parent, model);
      });
    });

    setting.addButton(btn => {
      btn.setButtonText('删除');
      btn.setWarning();
      btn.onClick(async () => {
        if (confirm(`确定删除模型 "${model.name}"？`)) {
          this.modelManager.deleteModel(model.name);
          if (this.plugin.settings.activeModelName === model.name) {
            this.plugin.settings.activeModelName = '';
            await this.plugin.saveSettings();
          }
          this.display();
        }
      });
    });
  }

  private renderModelForm(containerEl: HTMLElement, existing: ModelConfig | null): void {
    // Find the model section or use containerEl
    const section = containerEl.closest('.vertical-tab-content') || containerEl;

    // Remove existing form
    section.querySelectorAll('.model-edit-form').forEach(el => el.remove());

    const formDiv = section.createDiv({ cls: 'model-edit-form' });
    formDiv.style.border = '1px solid var(--background-modifier-border)';
    formDiv.style.borderRadius = '8px';
    formDiv.style.padding = '16px';
    formDiv.style.marginTop = '12px';
    formDiv.style.background = 'var(--background-secondary)';

    formDiv.createEl('h3', { text: existing ? `编辑模型: ${existing.name}` : '添加新模型' });

    // Name
    let nameInputEl: HTMLInputElement;
    new Setting(formDiv).setName('别名').setDesc('如 kimi、deepseek-v4').addText(text => {
      text.setPlaceholder('my-model');
      text.setValue(existing?.name || '');
      if (existing) text.setDisabled(true);
      nameInputEl = text.inputEl;
    });

    // Model ID
    let modelInputEl: HTMLInputElement;
    new Setting(formDiv).setName('Model ID').setDesc('如 kimi-k2.6、deepseek-v4-pro').addText(text => {
      text.setPlaceholder('model-id');
      text.setValue(existing?.ANTHROPIC_MODEL || '');
      modelInputEl = text.inputEl;
    });

    // API Key
    let keyInputEl: HTMLInputElement;
    new Setting(formDiv).setName('API Key').setDesc('API 密钥').addText(text => {
      text.setPlaceholder('sk-...');
      text.inputEl.type = 'password';
      text.setValue(existing?.ANTHROPIC_AUTH_TOKEN || '');
      keyInputEl = text.inputEl;
    });

    // Base URL
    let urlInputEl: HTMLInputElement;
    new Setting(formDiv).setName('Base URL').setDesc('API 地址').addText(text => {
      text.setPlaceholder('https://api.example.com/anthropic');
      text.setValue(existing?.ANTHROPIC_BASE_URL || '');
      urlInputEl = text.inputEl;
    });

    // Sub-agent Model (optional)
    let subInputEl: HTMLInputElement;
    new Setting(formDiv).setName('子代理模型 (可选)').setDesc('留空则使用主模型').addText(text => {
      text.setPlaceholder('sub-agent-model-id');
      text.setValue(existing?.CLAUDE_CODE_SUBAGENT_MODEL || '');
      subInputEl = text.inputEl;
    });

    // Buttons
    const btnDiv = formDiv.createDiv();
    btnDiv.style.display = 'flex';
    btnDiv.style.gap = '8px';
    btnDiv.style.marginTop = '12px';

    const saveBtn = btnDiv.createEl('button', { text: existing ? '保存' : '添加' });
    saveBtn.style.padding = '6px 16px';
    saveBtn.addEventListener('click', () => {
      const name = nameInputEl.value.trim();
      const modelId = modelInputEl.value.trim();
      const apiKey = keyInputEl.value.trim();
      const baseUrl = urlInputEl.value.trim();

      if (!name || !modelId || !apiKey || !baseUrl) {
        alert('请填写所有必填字段');
        return;
      }

      const config: ModelConfig = {
        name,
        ANTHROPIC_AUTH_TOKEN: apiKey,
        ANTHROPIC_BASE_URL: baseUrl,
        ANTHROPIC_MODEL: modelId,
        CLAUDE_CODE_SUBAGENT_MODEL: subInputEl.value.trim() || undefined,
        skipWebFetchPreflight: true,
      };

      this.modelManager.saveModel(config);
      this.display();
    });

    const cancelBtn = btnDiv.createEl('button', { text: '取消' });
    cancelBtn.style.padding = '6px 16px';
    cancelBtn.addEventListener('click', () => {
      formDiv.remove();
    });
  }
}
