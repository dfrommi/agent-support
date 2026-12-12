import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BeforeAgentStartEvent, ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { SkillCatalog } from "../skills/skill-catalog.ts";
import { renderAvailableSkills } from "../skills/skill-renderer.ts";
import type { ToolCatalog } from "../tools/tool-catalog.ts";

const EXTENSION_DIR = fileURLToPath(new URL("..", import.meta.url));
const SYSTEM_SECTIONS_DIR = path.resolve(EXTENSION_DIR, "../../../system-sections");

type Profile = "guided" | "autonomous";
type PromptOptions = BeforeAgentStartEvent["systemPromptOptions"];

// Opt tool authors into the always-loaded rules by name, never by matching their wording.
const shared = ["code", "code_search", "ask_user_question"];
const guidanceTools = {
	autonomous: shared,
	guided: [...shared, "read", "edit", "write", "undo", "codemode"],
};

function renderRules(options: PromptOptions, profile: Profile): string {
	const rules = new Set(["Preserve existing user changes."]);
	const visible = options.selectedTools.filter(name => !options.hiddenTools.includes(name));
	for (const name of visible) {
		if (!guidanceTools[profile].includes(name)) continue;
		for (const rule of options.toolGuidelines[name] ?? []) rules.add(rule.trim());
	}
	if (visible.includes("codemode")) {
		rules.add('For unfamiliar tools, `await api("tool_name")` in codemode shows their original guidance.');
	}
	for (const rule of options.promptGuidelines) rules.add(rule.trim());
	return [...rules].filter(Boolean).map(rule => `- ${rule}`).join("\n");
}

async function loadSystemPromptSections(profile: Profile): Promise<Record<string, string>> {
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

		// Replace Pi's default rules, including its hard-coded suggestion to use find.
		// Leave tool metadata intact for codemode discovery and later model switches.
		if (!options.customPrompt && !options.sections.rules) {
			options.sections.rules = renderRules(options, profile);
		}

		// Use Pi's built-in skills only as slash commands; publish this extension's curated list.
		options.skills = [];
		options.sections.skills = renderAvailableSkills(getSkillCatalog().availableForModel());
	});
}
