import { Notice, Plugin } from "obsidian";
import { Terminal } from "@xterm/xterm";

export default class XtermTestPlugin extends Plugin {
	async onload(): Promise<void> {
		new Notice("xterm test plugin loaded");
		console.log("xterm test: Terminal is", typeof Terminal);
	}

	async onunload(): Promise<void> {}
}
