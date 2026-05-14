import { App, PluginSettingTab, Setting } from "obsidian";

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
  recentConversations: ConversationMeta[];
  maxConversations: number;
}

export const DEFAULT_SETTINGS: AIPluginSettings = {
  defaultMode: 'terminal',
  preferredTool: 'claude',
  permissionMode: 'auto',
  terminalCwd: '',
  uiCwd: '',
  recentConversations: [],
  maxConversations: 50,
};

export class AISettingTab extends PluginSettingTab {
  plugin: { settings: AIPluginSettings; saveSettings: () => Promise<void> };

  constructor(app: App, plugin: { settings: AIPluginSettings; saveSettings: () => Promise<void> }) {
    super(app, plugin as any);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'AI Terminal Settings' });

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

    new Setting(containerEl)
      .setName('Max conversation history')
      .setDesc('Maximum number of recent conversations to keep')
      .addDropdown(dropdown =>
        dropdown
          .addOption('20', '20')
          .addOption('50', '50')
          .addOption('100', '100')
          .setValue(String(this.plugin.settings.maxConversations))
          .onChange(async (value) => {
            this.plugin.settings.maxConversations = Number(value);
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('Clear all conversation history')
      .setDesc('Remove all saved conversation history')
      .addButton(button =>
        button
          .setButtonText('Clear')
          .onClick(async () => {
            if (window.confirm('Are you sure you want to clear all conversation history? This cannot be undone.')) {
              this.plugin.settings.recentConversations = [];
              await this.plugin.saveSettings();
              this.display();
            }
          })
      );
  }
}
