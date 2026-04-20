import { Notice, Plugin } from "obsidian";
import { createRequire } from "node:module";
import { join } from "node:path";

export default class ModuleTestPlugin extends Plugin {
	async onload(): Promise<void> {
		const r = createRequire(join("D:/test", "main.js"));
		new Notice("module test plugin loaded");
		console.log("module test: createRequire works");
	}

	async onunload(): Promise<void> {}
}
