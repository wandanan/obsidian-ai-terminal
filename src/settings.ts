import { App, PluginSettingTab, Setting } from "obsidian";

export interface AIPluginSettings {
  defaultMode: 'terminal' | 'ui';
  preferredTool: string;
}

export const DEFAULT_SETTINGS: AIPluginSettings = {
  defaultMode: 'terminal',
  preferredTool: 'claude',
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
  }
}
