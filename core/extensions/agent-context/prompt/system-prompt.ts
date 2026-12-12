import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { SkillCatalog } from "../skills/skill-catalog.ts";
import { renderAvailableSkills } from "../skills/skill-renderer.ts";
import type { ToolCatalog } from "../tools/tool-catalog.ts";

const EXTENSION_DIR = fileURLToPath(new URL("..", import.meta.url));
const SYSTEM_SECTIONS_DIR = path.resolve(EXTENSION_DIR, "../../../system-sections");

async function loadSystemPromptSections(): Promise<Record<string, string>> {
	const files = await readdir(SYSTEM_SECTIONS_DIR, { withFileTypes: true });
	const markdownFiles = files
		.filter((file) => file.isFile() && file.name.endsWith(".md"))
		.sort((a, b) => a.name.localeCompare(b.name));
	const sections: Record<string, string> = {};

	for (const file of markdownFiles) {
		const match = /^\d+_([a-z][a-z0-9_-]*)\.md$/.exec(file.name);
		if (!match) throw new Error(`Invalid system section filename: ${file.name}`);
		const content = await readFile(path.join(SYSTEM_SECTIONS_DIR, file.name), "utf8");
		sections[match[1]] = content.replace(
			"{{PI_CONTEXT_REFERENCE}}",
			path.join(SYSTEM_SECTIONS_DIR, "references", "pi-context.md").replace(/\\/g, "/"),
		);
	}

	return sections;
}

export default function registerSystemPrompt(
	pi: ExtensionAPI,
	getSkillCatalog: () => SkillCatalog,
	getToolCatalog: () => ToolCatalog,
) {
	pi.on("before_agent_start", async (event) => {
		const options = event.systemPromptOptions;
		Object.assign(options.sections, await loadSystemPromptSections());
		const tools = getToolCatalog();
		tools.enforcePolicy();
		if (options.selectedTools) options.selectedTools = tools.filterDisabledNames(options.selectedTools);

		// Use Pi's built-in skills only as slash commands; publish this extension's curated list.
		options.skills = [];
		options.sections.skills = renderAvailableSkills(getSkillCatalog().availableForModel());
	});
}
