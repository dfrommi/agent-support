import type { ExtensionAPI, ToolInfo } from "@earendil-works/pi-coding-agent";
import { DISABLED_TOOLS, filterDisabledTools } from "../availability-policy.ts";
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


}
