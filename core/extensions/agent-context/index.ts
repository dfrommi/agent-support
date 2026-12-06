import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { isToolDisabled } from "./availability-policy.ts";
import registerSystemPrompt from "./prompt/system-prompt.ts";
import { SkillCatalog } from "./skills/skill-catalog.ts";
import registerSkillPiAdapter from "./skills/skill-pi-adapter.ts";
import { ToolCatalog } from "./tools/tool-catalog.ts";
import registerToolManager from "./tools/tool-manager-ui.ts";

/**
 * Connects Pi's loaded resources to the context adapters and renderers.
 */
export default function agentContext(pi: ExtensionAPI) {
	let skillCatalog: SkillCatalog | undefined;
	let toolCatalog: ToolCatalog | undefined;
	const getSkillCatalog = (): SkillCatalog => {
		if (!skillCatalog) throw new Error("Skill catalog is not initialized");
		return skillCatalog;
	};
	const getToolCatalog = (): ToolCatalog => {
		if (!toolCatalog) throw new Error("Tool catalog is not initialized");
		return toolCatalog;
	};

	pi.on("tool_call", (event) => {
		if (isToolDisabled(event.toolName)) {
			return { block: true, reason: `${event.toolName} is disabled by the hard-coded tool list.` };
		}
	});

	pi.on("session_start", async () => {
		skillCatalog = await SkillCatalog.createFromCommands(pi);
		toolCatalog = ToolCatalog.createFromPi(pi);
	});

	registerToolManager(pi, getToolCatalog);
	registerSkillPiAdapter(pi, getSkillCatalog);
	registerSystemPrompt(pi, getSkillCatalog, getToolCatalog);
}
