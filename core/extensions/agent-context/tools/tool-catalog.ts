import type { BuildSystemPromptOptions, ExtensionAPI, ToolInfo } from "@earendil-works/pi-coding-agent";
import { ToolOverrideManager, type ToolModelInvocationOverride } from "./tool-override-manager.ts";

const DEFAULT_TOOLS = ["read", "bash", "edit", "write"];
const BASH_FILE_OPS_GUIDELINE = "Use bash for file operations like ls, rg, fd";

export interface ToolDescriptor {
	name: string;
	snippet: string;
}

/**
 * Session snapshot of Pi's configured tools.
 *
 * The catalog is the single source of truth for tool discovery, configured
 * overrides, active-tool application, and prompt rendering.
 */
export class ToolCatalog {
	private constructor(
		private readonly pi: ExtensionAPI,
		private readonly overrides: ToolOverrideManager,
		private readonly tools: Map<string, ToolInfo>,
		private readonly defaultActiveTools: ReadonlySet<string>,
	) {}

	static createFromPi(pi: ExtensionAPI, overrides: ToolOverrideManager): ToolCatalog {
		return new ToolCatalog(
			pi,
			overrides,
			new Map(pi.getAllTools().map((tool) => [tool.name, tool])),
			new Set(pi.getActiveTools()),
		);
	}

	getAllTools(): ToolInfo[] {
		return [...this.tools.values()];
	}

	get(name: string): ToolInfo | undefined {
		return this.tools.get(name);
	}

	enabledNames(): string[] {
		const disabled = this.overrides.disabledNames();
		return this.pi.getActiveTools().filter((name) => !disabled.has(name));
	}

	isEnabled(name: string): boolean {
		return this.enabledNames().includes(name);
	}

	isDefaultEnabled(name: string): boolean {
		return this.defaultActiveTools.has(name);
	}

	getOverride(name: string): ToolModelInvocationOverride | undefined {
		return this.overrides.getOverride(name);
	}

	async setOverride(name: string, override: ToolModelInvocationOverride | undefined): Promise<void> {
		await this.overrides.setOverride(name, override);
		this.applyToPi();
	}

	applyToPi(): void {
		const disabled = this.overrides.disabledNames();
		this.pi.setActiveTools(this.pi.getActiveTools().filter((name) => !disabled.has(name)));
	}

	activeNames(options: BuildSystemPromptOptions): string[] {
		return options.selectedTools ?? DEFAULT_TOOLS;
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
