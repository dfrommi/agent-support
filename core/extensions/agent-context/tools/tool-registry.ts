import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Tools to disable at session start. Add or remove names here.
const DISABLED_TOOLS = ["copilot_credit_usage"];

/**
 * Registers runtime availability rules for Pi tools.
 *
 * Prompt representation belongs to ToolCatalog. This module owns only the
 * active tool set exposed by Pi.
 */
export default function registerToolRegistry(pi: ExtensionAPI) {
	pi.on("session_start", () => {
		if (DISABLED_TOOLS.length === 0) return;
		const active = pi.getActiveTools();
		pi.setActiveTools(active.filter((name) => !DISABLED_TOOLS.includes(name)));
	});
}
