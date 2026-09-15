import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { renderAvailableSkills } from "../skills/skill-renderer.ts";
import { renderAvailableTools, renderToolGuidelines } from "../tools/tool-renderer.ts";
import { ToolCatalog } from "../tools/tool-catalog.ts";
import { renderPiDocs } from "./pi-docs.ts";
import { renderProjectContext, renderSystemPrompt } from "./system-renderer.ts";

export default function registerSystemPrompt(pi: ExtensionAPI) {
	pi.on("before_agent_start", (event) => {
		const options = event.systemPromptOptions;
		if (!options.customPrompt) return undefined;

		const tools = new ToolCatalog(options);
		return {
			systemPrompt: renderSystemPrompt(options.customPrompt, {
				tools: renderAvailableTools(tools),
				guidelines: renderToolGuidelines(tools),
				piDocs: renderPiDocs(),
				appendSystemPrompt: options.appendSystemPrompt,
				projectContext: renderProjectContext(options.contextFiles ?? []),
				skills: renderAvailableSkills(options.skills ?? []),
				cwd: options.cwd,
			}),
		};
	});
}
