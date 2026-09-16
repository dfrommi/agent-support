import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import registerSystemPrompt from "./prompt/system-prompt.ts";
import { SkillCatalog } from "./skills/skill-catalog.ts";
import registerSkillPiAdapter from "./skills/skill-pi-adapter.ts";
import { SkillOverrideManager } from "./skills/skill-override-manager.ts";
import { ToolCatalog } from "./tools/tool-catalog.ts";
import registerToolManager from "./tools/tool-manager-ui.ts";
import { ToolOverrideManager } from "./tools/tool-override-manager.ts";

/**
 * Connects Pi's loaded resources to the context adapters and renderers.
 */
export default async function agentContext(pi: ExtensionAPI) {
	const skillOverrides = await SkillOverrideManager.load();
	const toolOverrides = await ToolOverrideManager.load();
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

	pi.on("session_start", async () => {
		skillCatalog = await SkillCatalog.createFromCommands(pi, skillOverrides);
		toolCatalog = ToolCatalog.createFromPi(pi, toolOverrides);
	});

	registerToolManager(pi, getToolCatalog);
	registerSkillPiAdapter(pi, getSkillCatalog, skillOverrides);
	registerSystemPrompt(pi, getSkillCatalog, getToolCatalog);
}
