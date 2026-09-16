import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import registerSystemPrompt from "./prompt/system-prompt.ts";
import { SkillCatalog } from "./skills/skill-catalog.ts";
import registerSkillPiAdapter from "./skills/skill-pi-adapter.ts";
import { SkillOverrideManager } from "./skills/skill-override-manager.ts";
import registerToolRegistry from "./tools/tool-registry.ts";

/**
 * Connects Pi's loaded resources to the context adapters and renderers.
 */
export default async function agentContext(pi: ExtensionAPI) {
	const overrides = await SkillOverrideManager.load();
	let skillCatalog: SkillCatalog | undefined;
	const getSkillCatalog = (): SkillCatalog => {
		if (!skillCatalog) throw new Error("Skill catalog is not initialized");
		return skillCatalog;
	};

	pi.on("session_start", async () => {
		skillCatalog = await SkillCatalog.createFromCommands(pi, overrides);
	});

	registerToolRegistry(pi);
	registerSkillPiAdapter(pi, getSkillCatalog, overrides);
	registerSystemPrompt(pi, getSkillCatalog);
}
