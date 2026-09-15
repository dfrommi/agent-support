import type { ToolCatalog } from "./tool-catalog.ts";

export function renderAvailableTools(tools: ToolCatalog): string {
	const available = tools.available();
	return available.length > 0 ? available.map((tool) => `- ${tool.name}: ${tool.snippet}`).join("\n") : "(none)";
}

export function renderToolGuidelines(tools: ToolCatalog): string {
	return tools.guidelines().map((guideline) => `- ${guideline}`).join("\n");
}
