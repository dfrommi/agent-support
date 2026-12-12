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

function renderRules(markdown: string, options: PromptOptions): string {
	const rules = markdown.split("\n").filter(line => {
		const tool = /^- `([^`]+)`:/.exec(line)?.[1];
		return !tool || (options.selectedTools.includes(tool) && !options.hiddenTools.includes(tool));
	});
	for (const rule of options.promptGuidelines) {
		if (rule.trim()) rules.push(`- ${rule.trim()}`);
	}
	return rules.join("\n");
}

export function selectSectionFiles(files: string[], profile: Profile): Map<string, string> {
	const selected = new Map<string, string>();
	for (const file of files.toSorted((a, b) => path.basename(a).localeCompare(path.basename(b)))) {
		const match = /^\d+_([a-z][a-z0-9_-]*)(?:\.(guided|autonomous))?\.md$/.exec(path.basename(file));
		if (!match) throw new Error(`Invalid system section filename: ${file}`);
		const [, name, variant] = match;
		if (variant === profile || (!variant && !selected.has(name))) selected.set(name, file);
	}
	return selected;
}

async function loadSystemPromptSections(profile: Profile): Promise<Record<string, string>> {
	const files: string[] = [];
	for (const dir of ["", "profiles"]) {
		for (const file of await readdir(path.join(SYSTEM_SECTIONS_DIR, dir), { withFileTypes: true })) {
			if (file.isFile() && file.name.endsWith(".md")) files.push(path.join(dir, file.name));
		}
	}
	const sections: Record<string, string> = {};
	for (const [name, file] of selectSectionFiles(files, profile)) {
		sections[name] = (await readFile(path.join(SYSTEM_SECTIONS_DIR, file), "utf8")).trim();
	}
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
		if (sections.docs) {
			const useSkill = options.selectedTools.includes("load_skill") && getSkillCatalog().get("pi-context");
			sections.docs = sections.docs.replace(
				"{{PI_CONTEXT_REFERENCE}}",
				useSkill ? "load the `pi-context` skill" : `read \`${path.resolve(EXTENSION_DIR, "../../skills/pi-context/SKILL.md")}\``,
			);
		}
		// Respect explicit overrides. Keep the original tool metadata available to codemode.
		if (options.customPrompt || options.sections.rules) delete sections.rules;
		else if (sections.rules) sections.rules = renderRules(sections.rules, options);
		Object.assign(options.sections, sections);

		// Use Pi's built-in skills only as slash commands; publish this extension's curated list.
		options.skills = [];
		options.sections.skills = sections.skills ?? renderAvailableSkills(getSkillCatalog().availableForModel());
	});
}
