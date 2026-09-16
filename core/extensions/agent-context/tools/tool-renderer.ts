import type { BuildSystemPromptOptions } from "@earendil-works/pi-coding-agent";
import type { ToolCatalog } from "./tool-catalog.ts";

export function renderAvailableTools(tools: ToolCatalog, options: BuildSystemPromptOptions): string {
	const available = tools.available(options);
	return available.length > 0 ? available.map((tool) => `- ${tool.name}: ${tool.snippet}`).join("\n") : "(none)";
}

export function renderToolGuidelines(tools: ToolCatalog, options: BuildSystemPromptOptions): string {
	return tools.guidelines(options).map((guideline) => `- ${guideline}`).join("\n");
}
