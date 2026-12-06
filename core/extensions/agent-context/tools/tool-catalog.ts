import type { BuildSystemPromptOptions, ExtensionAPI, ToolInfo } from "@earendil-works/pi-coding-agent";
import { DISABLED_TOOLS, filterDisabledTools } from "../availability-policy.ts";

const DEFAULT_TOOLS = ["read", "bash", "edit", "write"];
const BASH_FILE_OPS_GUIDELINE = "Use bash for file operations like ls, rg, fd";

export interface ToolDescriptor {
	name: string;
	snippet: string;
}

export interface ToolAvailability {
	enabled: boolean;
	reasons: string[];
}

/**
 * Session snapshot of Pi's configured tools and the extension's hard-coded policy.
 */
export class ToolCatalog {
	private constructor(
		private readonly pi: ExtensionAPI,
		private readonly tools: Map<string, ToolInfo>,
		private readonly disabledNames: ReadonlySet<string>,
	) {}

	static createFromPi(pi: ExtensionAPI): ToolCatalog {
		const catalog = new ToolCatalog(
			pi,
			new Map(pi.getAllTools().map((tool) => [tool.name, tool])),
			new Set(DISABLED_TOOLS),
		);
		catalog.enforcePolicy();
		return catalog;
	}

	getAllTools(): ToolInfo[] {
		return [...this.tools.values()];
	}

	get(name: string): ToolInfo | undefined {
		return this.tools.get(name);
	}

	enabledNames(): string[] {
		return filterDisabledTools(this.pi.getActiveTools(), this.disabledNames);
	}

	isEnabled(name: string): boolean {
		return this.enabledNames().includes(name);
	}

	getAvailability(name: string): ToolAvailability {
		const inActiveToolSet = this.pi.getActiveTools().includes(name);
		const reasons: string[] = [];
		if (this.disabledNames.has(name)) reasons.push("Disabled by the hard-coded tool list");
		if (inActiveToolSet) reasons.push("Active in Pi's tool set");
		else reasons.push("Not active in Pi's tool set");
		return { enabled: inActiveToolSet && !this.disabledNames.has(name), reasons };
	}

	/** Keep hard-coded restrictions in effect if another extension changes the active set. */
	enforcePolicy(): void {
		const activeTools = this.pi.getActiveTools();
		const filtered = filterDisabledTools(activeTools, this.disabledNames);
		if (filtered.length !== activeTools.length) this.pi.setActiveTools(filtered);
	}

	filterDisabledNames(names: readonly string[]): string[] {
		return filterDisabledTools(names, this.disabledNames);
	}

	activeNames(options: BuildSystemPromptOptions): string[] {
		return this.filterDisabledNames(options.selectedTools ?? DEFAULT_TOOLS);
	}

	has(name: string, options: BuildSystemPromptOptions): boolean {
		return this.activeNames(options).includes(name);
	}

	available(options: BuildSystemPromptOptions): ToolDescriptor[] {
		const snippets = options.toolSnippets ?? {};
		return this.activeNames(options).flatMap((name) => {
			const snippet = snippets[name];
			return snippet ? [{ name, snippet }] : [];
		});
	}

	guidelines(options: BuildSystemPromptOptions): string[] {
		const list: string[] = [];
		if (this.has("bash", options) && !this.has("grep", options) && !this.has("find", options) && !this.has("ls", options)) {
			list.push(BASH_FILE_OPS_GUIDELINE);
		}
		for (const guideline of options.promptGuidelines ?? []) {
			const trimmed = guideline.trim();
			if (trimmed) list.push(trimmed);
		}
		return [...new Set(list)];
	}
}
