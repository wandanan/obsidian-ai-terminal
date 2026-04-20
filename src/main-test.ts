import { Notice, Plugin } from "obsidian";

export default class TestPlugin extends Plugin {
	async onload(): Promise<void> {
		new Notice("Hello from test plugin!");
		console.log("Test plugin loaded successfully");
	}

	async onunload(): Promise<void> {
		console.log("Test plugin unloaded");
	}
}
