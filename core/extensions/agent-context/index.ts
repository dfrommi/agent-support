import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import registerSystemPrompt from "./prompt/system-prompt.ts";
import registerSkillPiAdapter from "./skills/skill-pi-adapter.ts";
import registerToolRegistry from "./tools/tool-registry.ts";

/**
 * Connects Pi's loaded resources to the context adapters and renderers.
 */
export default function agentContext(pi: ExtensionAPI) {
	registerToolRegistry(pi);
	registerSkillPiAdapter(pi);
	registerSystemPrompt(pi);
}
