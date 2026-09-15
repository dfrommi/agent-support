import type { BuildSystemPromptOptions } from "@earendil-works/pi-coding-agent";

const DEFAULT_TOOLS = ["read", "bash", "edit", "write"];
const BASH_FILE_OPS_GUIDELINE = "Use bash for file operations like ls, rg, fd";

export interface ToolDescriptor {
	name: string;
	snippet: string;
}

export class ToolCatalog {
	private readonly options: BuildSystemPromptOptions;

	constructor(options: BuildSystemPromptOptions) {
		this.options = options;
	}

	activeNames(): string[] {
		return this.options.selectedTools ?? DEFAULT_TOOLS;
	}

	has(name: string): boolean {
		return this.activeNames().includes(name);
	}

	available(): ToolDescriptor[] {
		const snippets = this.options.toolSnippets ?? {};
		return this.activeNames().flatMap((name) => {
			const snippet = snippets[name];
			return snippet ? [{ name, snippet }] : [];
		});
	}

	guidelines(): string[] {
		const list: string[] = [];
		if (this.has("bash") && !this.has("grep") && !this.has("find") && !this.has("ls")) {
			list.push(BASH_FILE_OPS_GUIDELINE);
		}
		for (const guideline of this.options.promptGuidelines ?? []) {
			const trimmed = guideline.trim();
			if (trimmed) list.push(trimmed);
		}
		return [...new Set(list)];
	}
}
