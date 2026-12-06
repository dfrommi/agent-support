import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { SkillCatalog } from "../skills/skill-catalog.ts";
import { renderAvailableSkills } from "../skills/skill-renderer.ts";
import { ToolCatalog } from "../tools/tool-catalog.ts";
import { renderAvailableTools, renderToolGuidelines } from "../tools/tool-renderer.ts";
import { renderPiDocs } from "./pi-docs.ts";
import { renderProjectContext, renderSystemPrompt } from "./system-renderer.ts";

export default function registerSystemPrompt(
	pi: ExtensionAPI,
	getSkillCatalog: () => SkillCatalog,
	getToolCatalog: () => ToolCatalog,
) {
	pi.on("before_agent_start", async (event) => {
		const options = event.systemPromptOptions;
		const tools = getToolCatalog();
		tools.enforcePolicy();
		if (options.selectedTools) options.selectedTools = tools.filterDisabledNames(options.selectedTools);
		if (!options.customPrompt) return undefined;

		const skills = getSkillCatalog();
		return {
			systemPrompt: renderSystemPrompt(options.customPrompt, {
				tools: renderAvailableTools(tools, options),
				guidelines: renderToolGuidelines(tools, options),
				piDocs: renderPiDocs(),
				appendSystemPrompt: options.appendSystemPrompt,
				projectContext: renderProjectContext(options.contextFiles ?? []),
				skills: renderAvailableSkills(skills.availableForModel()),
				cwd: options.cwd,
			}),
		};
	});
}
