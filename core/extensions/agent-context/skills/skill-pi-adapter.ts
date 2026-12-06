import { keyHint, type ExtensionAPI, type ExtensionContext, type InputEventResult, type Skill, type Theme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { SkillCatalog } from "./skill-catalog.ts";
import { getSkillCompletions, parseSkillInput } from "./skill-input.ts";
import { loadSkillDocument } from "./skill-loader.ts";
import { showSkillManager } from "./skill-manager-ui.ts";
import { SkillOverrideManager } from "./skill-override-manager.ts";
import { getLoadedSkillNames } from "./skill-load-state.ts";
import { renderFullSkill } from "./skill-renderer.ts";

function renderSkillLabel(skillName: string, theme: Theme): string {
	return (
		theme.fg("customMessageLabel", `${theme.bold("[skill]")} `) +
		theme.fg("customMessageText", skillName) +
		theme.fg("dim", ` (${keyHint("app.tools.expand", "to expand")})`)
	);
}

async function formatSkill(skill: Skill): Promise<string> {
	return renderFullSkill(skill, await loadSkillDocument(skill));
}

export default function registerSkillPiAdapter(pi: ExtensionAPI, getSkillCatalog: () => SkillCatalog, overrides: SkillOverrideManager) {
	const loadedSkills = new Map<string, Promise<string>>();
	function restoreLoadedSkills(ctx: ExtensionContext): void {
		loadedSkills.clear();
		for (const name of getLoadedSkillNames(ctx.sessionManager.getBranch())) loadedSkills.set(name, Promise.resolve(""));
	}
	async function loadSkill(skill: Skill): Promise<string> {
		const existing = loadedSkills.get(skill.name);
		if (existing) {
			await existing;
			return `Skill already loaded in this session: ${skill.name}.`;
		}

		const loading = formatSkill(skill);
		loadedSkills.set(skill.name, loading);
		try {
			return await loading;
		} catch (error) {
			if (loadedSkills.get(skill.name) === loading) loadedSkills.delete(skill.name);
			throw error;
		}
	}
	pi.registerMessageRenderer("skill", (message, { expanded }, theme) => {
		const details = message.details as { name?: string } | undefined;
		const label = renderSkillLabel(details?.name ?? "skill", theme);
		if (!expanded) return new Text(label, 0, 0);
		const content = typeof message.content === "string" ? message.content : message.content.map((part) => (part.type === "text" ? part.text : "[image]")).join("\n");
		return new Text(`${label}\n${content}`, 0, 0);
	});
	pi.on("session_start", (_event, ctx) => {
		restoreLoadedSkills(ctx);
		ctx.ui.addAutocompleteProvider((current) => ({
			triggerCharacters: ["$"],
			async getSuggestions(lines, cursorLine, cursorCol, options) {
				const beforeCursor = (lines[cursorLine] ?? "").slice(0, cursorCol);
				const completions = getSkillCompletions(beforeCursor, getSkillCatalog());
				if (completions === undefined || options.signal.aborted) return current.getSuggestions(lines, cursorLine, cursorCol, options);
				return { prefix: completions.prefix, items: completions.items };
			},
			applyCompletion: (lines, cursorLine, cursorCol, item, prefix) => current.applyCompletion(lines, cursorLine, cursorCol, item, prefix),
		}));
	});
	pi.on("session_tree", (_event, ctx) => restoreLoadedSkills(ctx));

	pi.on("input", async (event): Promise<InputEventResult> => {
		if (event.source === "extension") return { action: "continue" };
		const input = parseSkillInput(event.text, getSkillCatalog());
		if (!input) return { action: "continue" };

		const blocks = await Promise.all(input.requested.map(loadSkill));
		for (let index = 0; index < input.requested.length; index++) {
			await pi.sendMessage({
				customType: "skill",
				content: blocks[index],
				display: true,
				details: { name: input.requested[index].name },
			}, input.userText || index < input.requested.length - 1 ? undefined : { triggerTurn: true });
		}
		if (!input.userText) return { action: "handled" };
		return { action: "transform", text: input.userText, ...(event.images ? { images: event.images } : {}) };
	});

	pi.registerCommand("skills", {
		description: "Show and override skill model-invocation settings",
		handler: async (_args, ctx) => showSkillManager(ctx, getSkillCatalog(), overrides),
	});

	pi.registerTool({
		name: "load_skill",
		label: "Load Skill",
		description: "Load a skill by its exact name and return its full instructions.",
		promptSnippet: "Load a skill's full instructions by exact name",
		parameters: Type.Object({ name: Type.String({ description: "Exact skill name." }) }),
		renderCall(args, theme) {
			const skillName = typeof args.name === "string" ? args.name : "skill";
			return new Text(renderSkillLabel(skillName, theme), 0, 0);
		},
		renderResult(result, { expanded, isPartial }, _theme, _context) {
			if (!expanded && !result.isError) return new Text("", 0, 0);
			if (isPartial) return new Text("", 0, 0);
			const text = result.content.filter((block) => block.type === "text").map((block) => block.text).join("\n");
			return new Text(text, 0, 0);
		},
		execute: async (_toolCallId, params) => {
			const skill = getSkillCatalog().get(params.name);
			if (!skill) return { content: [{ type: "text", text: `Error: skill not found: ${params.name}` }], details: {}, isError: true };
			try {
				return { content: [{ type: "text", text: await loadSkill(skill) }], details: { name: skill.name } };
			} catch (error) {
				return {
					content: [{ type: "text", text: `Error loading skill ${skill.name}: ${error instanceof Error ? error.message : String(error)}` }],
					details: {},
					isError: true,
				};
			}
		},
	});
}
