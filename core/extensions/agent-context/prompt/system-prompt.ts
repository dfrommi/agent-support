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

// Keep tool mechanics in the schemas. Spend prompt space on trade-offs the schemas miss.
const includeAuthorGuidance = new Set(["code", "code_search", "ask_user_question"]);
const toolHints = new Map([
	["edit", "Keep edit matches short and unique. Batch changes that should roll back together. Use replaceAll only if every match should change."],
	["undo", "Prefer undo to revert your last edit to a file in full without regenerating the old text."],
	["codemode", 'Use codemode to filter large results or batch independent reads. `await api("name")` shows original tool guidance.'],
	["job", "While a job runs, do independent work, then wait once. Repeat the check if its inputs changed."],
]);

function renderRules(options: PromptOptions): string {
	const rules = new Set(["Preserve existing user changes."]);
	for (const name of options.selectedTools) {
		if (options.hiddenTools.includes(name)) continue;
		if (includeAuthorGuidance.has(name)) {
			for (const rule of options.toolGuidelines[name] ?? []) rules.add(rule.trim());
		}
		const hint = toolHints.get(name);
		if (hint) rules.add(hint);
	}
	for (const rule of options.promptGuidelines) rules.add(rule.trim());
	return [...rules].filter(Boolean).map(rule => `- ${rule}`).join("\n");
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
		Object.assign(options.sections, sections);

		// Replace Pi's default rules, including its hard-coded suggestion to use find.
		// Leave tool metadata intact for codemode discovery and later model switches.
		if (!options.customPrompt && !options.sections.rules) {
			options.sections.rules = renderRules(options);
		}

		// Use Pi's built-in skills only as slash commands; publish this extension's curated list.
		options.skills = [];
		options.sections.skills = sections.skills ?? renderAvailableSkills(getSkillCatalog().availableForModel());
	});
}
