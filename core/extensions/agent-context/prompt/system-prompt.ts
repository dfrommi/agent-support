import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { SkillCatalog } from "../skills/skill-catalog.ts";
import { renderAvailableSkills } from "../skills/skill-renderer.ts";
import type { ToolCatalog } from "../tools/tool-catalog.ts";

const EXTENSION_DIR = fileURLToPath(new URL("..", import.meta.url));
const SYSTEM_SECTIONS_DIR = path.resolve(EXTENSION_DIR, "../../../system-sections");

async function loadSystemPromptSections(profile: "guided" | "autonomous"): Promise<Record<string, string>> {
	const files = await readdir(SYSTEM_SECTIONS_DIR, { withFileTypes: true });
	const markdownFiles = files
		.filter((file) => file.isFile() && file.name.endsWith(".md"))
		.sort((a, b) => a.name.localeCompare(b.name));
	const sections: Record<string, string> = {};

	for (const file of markdownFiles) {
		const match = /^\d+_([a-z][a-z0-9_-]*)\.md$/.exec(file.name);
		if (!match) throw new Error(`Invalid system section filename: ${file.name}`);
		sections[match[1]] = (await readFile(path.join(SYSTEM_SECTIONS_DIR, file.name), "utf8")).trim();
	}

	sections.execution = (await readFile(path.join(SYSTEM_SECTIONS_DIR, "profiles", profile + ".md"), "utf8")).trim();

	return sections;
}

export default function registerSystemPrompt(
	pi: ExtensionAPI,
	getSkillCatalog: () => SkillCatalog,
	getToolCatalog: () => ToolCatalog,
) {
	pi.on("before_agent_start", async (event, ctx) => {
		const options = event.systemPromptOptions;

		const tools = getToolCatalog();
		tools.enforcePolicy();
		if (options.selectedTools) options.selectedTools = tools.filterDisabledNames(options.selectedTools);

		// Choose at run start, not session start: planning and implementation can use different models.
		const profile = ctx.model?.id === "gpt-6.3-astra" ? "autonomous" : "guided";
		const sections = await loadSystemPromptSections(profile);
		const useSkill = options.selectedTools.includes("load_skill") && getSkillCatalog().get("pi-context");
		sections.docs = sections.docs.replace(
			"{{PI_CONTEXT_REFERENCE}}",
			useSkill ? "load the `pi-context` skill" : `read \`${path.resolve(EXTENSION_DIR, "../../skills/pi-context/SKILL.md")}\``,
		);
		Object.assign(options.sections, sections);

		// Keep the editor's safeguards and any custom rules; relax only Pi's routing hints.
		if (profile === "autonomous") {
			for (const [tool, prefix] of [["read", "Use read to examine files"], ["codemode", "Use codemode to batch"]]) {
				const rules = options.toolGuidelines[tool];
				if (rules) options.toolGuidelines[tool] = rules.filter((rule) => !rule.startsWith(prefix));
			}
		}

		// Use Pi's built-in skills only as slash commands; publish this extension's curated list.
		options.skills = [];
		options.sections.skills = renderAvailableSkills(getSkillCatalog().availableForModel());
	});
}
