import { App, PluginSettingTab, Setting } from "obsidian";
import { ModelManager } from "./ui-mode/models/ModelManager";
import type { ModelConfig } from "./ui-mode/models/ModelManager";
import { SkillManager } from "./ui-mode/models/SkillManager";
import type { SkillEntry } from "./ui-mode/models/SkillManager";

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
  enabledSkills: string[];
  systemRules: string;
  recentCwds: string[];
}

export const DEFAULT_SETTINGS: AIPluginSettings = {
  defaultMode: 'terminal',
  preferredTool: 'claude',
  permissionMode: 'auto',
  terminalCwd: '',
  uiCwd: '',
  activeModelName: '',
  enabledSkills: [],
  systemRules: '',
  recentCwds: [],
};

export class AISettingTab extends PluginSettingTab {
  plugin: { settings: AIPluginSettings; saveSettings: () => Promise<void>; applySystemRules: (rules: string) => void };
  private modelManager: ModelManager;
  private skillManager: SkillManager;

  constructor(app: App, plugin: { settings: AIPluginSettings; saveSettings: () => Promise<void>; applySystemRules: (rules: string) => void }) {
    super(app, plugin as any);
    this.plugin = plugin;
    const homeDir = process.env.HOME || process.env.USERPROFILE || '';
    this.modelManager = new ModelManager(homeDir);
    this.skillManager = new SkillManager(homeDir, plugin.settings.enabledSkills);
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

    // ─── System Rules ───

    containerEl.createEl('h2', { text: '系统规则' });
    containerEl.createEl('p', {
      text: '自定义 AI 行为规则。这些规则会作为系统提示词注入到每次会话中。',
      cls: 'setting-item-description',
    });

    new Setting(containerEl)
      .setName('自定义规则')
      .setDesc('每行一条规则，例如："始终使用中文回复"、"代码风格偏好简洁"')
      .addTextArea(text => {
        text
          .setPlaceholder('始终使用中文回复\n优先使用 TypeScript 而非 JavaScript\n代码注释使用中文')
          .setValue(this.plugin.settings.systemRules)
          .onChange(async (value) => {
            this.plugin.settings.systemRules = value;
            await this.plugin.saveSettings();
            this.plugin.applySystemRules(value);
          });
        text.inputEl.rows = 6;
        text.inputEl.style.fontFamily = 'var(--font-mono)';
        text.inputEl.style.fontSize = '13px';
      });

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

    // ─── Skill Management ───

    try {
      containerEl.createEl('h2', { text: '技能管理' });
      containerEl.createEl('p', {
        text: '管理 Claude Code 技能。技能安装在 ~/.claude/skills/<名称>/SKILL.md，启用后将在会话中可用。',
        cls: 'setting-item-description',
      });

      this.renderSkillSection(containerEl);
    } catch (e) {
      console.error('[AI Terminal] Skill management section error:', e);
      containerEl.createEl('p', {
        text: `技能管理加载失败: ${e instanceof Error ? e.message : String(e)}`,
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

  // ─── Skill Management ───

  private skillFormVisible = false;

  private renderSkillSection(containerEl: HTMLElement): void {
    this.skillManager.setEnabled(this.plugin.settings.enabledSkills);
    const skills = this.skillManager.listSkills();

    if (skills.length === 0) {
      containerEl.createEl('p', {
        text: '暂无已安装的技能。在 ~/.claude/skills/<名称>/ 中创建 SKILL.md 文件，或使用下方表单导入。',
        cls: 'setting-item-description',
      });
    }

    for (const skill of skills) {
      this.renderSkillItem(containerEl, skill);
    }

    // 导入技能按钮 + 表单
    if (!this.skillFormVisible) {
      const addDiv = containerEl.createDiv();
      addDiv.style.marginTop = '12px';
      const addBtn = addDiv.createEl('button', { text: '+ 导入新技能' });
      addBtn.style.padding = '6px 16px';
      addBtn.style.fontSize = '13px';
      addBtn.style.cursor = 'pointer';
      addBtn.addEventListener('click', () => {
        this.skillFormVisible = true;
        this.display();
      });
    } else {
      this.renderSkillForm(containerEl);
    }
  }

  private renderSkillItem(containerEl: HTMLElement, skill: SkillEntry): void {
    const setting = new Setting(containerEl);
    setting.setName(skill.name);
    setting.setDesc(
      (skill.tools && skill.tools.length > 0 ? `工具: ${skill.tools.join(", ")}` : '无工具限制') +
      (skill.permissionMode ? ` · 权限: ${skill.permissionMode}` : '')
    );

    setting.addButton(btn => {
      btn.setButtonText('删除');
      btn.setWarning();
      btn.onClick(async () => {
        if (confirm(`确定删除技能 "${skill.name}"？这将移除 ~/.claude/skills/${skill.id}/ 目录。`)) {
          this.skillManager.removeSkill(skill.id);
          this.plugin.settings.enabledSkills = this.plugin.settings.enabledSkills.filter(s => s !== skill.id);
          await this.plugin.saveSettings();
          this.display();
        }
      });
    });

    setting.addToggle(toggle => {
      toggle.setValue(skill.enabled);
      toggle.onChange(async (value) => {
        skill.enabled = value;
        const names = new Set(this.plugin.settings.enabledSkills);
        if (value) names.add(skill.id);
        else names.delete(skill.id);
        this.plugin.settings.enabledSkills = [...names];
        await this.plugin.saveSettings();
      });
    });
  }

  private renderSkillForm(containerEl: HTMLElement): void {
    const formDiv = containerEl.createDiv();
    formDiv.style.border = '1px solid var(--background-modifier-border)';
    formDiv.style.borderRadius = '8px';
    formDiv.style.padding = '16px';
    formDiv.style.marginTop = '12px';
    formDiv.style.background = 'var(--background-secondary)';

    formDiv.createEl('h3', { text: '导入新技能' });

    let idInput: HTMLInputElement;
    new Setting(formDiv).setName('目录名').setDesc('技能标识符，如 my-skill').addText(t => {
      t.setPlaceholder('my-skill');
      idInput = t.inputEl;
    });

    let nameInput: HTMLInputElement;
    new Setting(formDiv).setName('名称').setDesc('技能显示名称').addText(t => {
      t.setPlaceholder('我的技能');
      nameInput = t.inputEl;
    });

    let descInput: HTMLTextAreaElement;
    new Setting(formDiv).setName('描述').setDesc('技能功能描述').addTextArea(t => {
      t.setPlaceholder('描述此技能的用途和触发场景');
      descInput = t.inputEl;
      descInput.rows = 3;
    });

    let toolsInput: HTMLInputElement;
    new Setting(formDiv).setName('工具 (可选)').setDesc('逗号分隔，如 Read, Write, Bash').addText(t => {
      t.setPlaceholder('Read, Write, Edit, Glob, Grep, Bash');
      toolsInput = t.inputEl;
    });

    const btnDiv = formDiv.createDiv();
    btnDiv.style.display = 'flex';
    btnDiv.style.gap = '8px';
    btnDiv.style.marginTop = '12px';

    const saveBtn = btnDiv.createEl('button', { text: '安装' });
    saveBtn.style.padding = '6px 16px';
    saveBtn.addEventListener('click', () => {
      const id = idInput.value.trim();
      const name = nameInput.value.trim();
      const desc = descInput.value.trim();
      if (!id || !name || !desc) {
        alert('请填写目录名、名称和描述');
        return;
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
        alert('目录名只能包含字母、数字、横线和下划线');
        return;
      }

      const tools = toolsInput.value.trim()
        ? toolsInput.value.split(",").map(s => s.trim()).filter(Boolean)
        : undefined;

      const ok = this.skillManager.installSkill({ id, name, description: desc, tools });
      if (ok) {
        this.skillFormVisible = false;
        this.display();
      } else {
        alert('安装失败，请检查控制台错误');
      }
    });

    const cancelBtn = btnDiv.createEl('button', { text: '取消' });
    cancelBtn.style.padding = '6px 16px';
    cancelBtn.addEventListener('click', () => {
      this.skillFormVisible = false;
      this.display();
    });
  }
}
