import { keyHint, type ExtensionAPI, type ExtensionContext, type InputEventResult, type Skill, type Theme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { SkillCatalog } from "./skill-catalog.ts";
import { getSkillCompletions, parseSkillInput } from "./skill-input.ts";
import { loadSkillContent } from "./skill-loader.ts";
import { showSkillManager } from "./skill-manager-ui.ts";
import { showSkillPicker } from "./skill-picker-ui.ts";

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
	return renderFullSkill(skill, await loadSkillContent(skill));
}

export default function registerSkillPiAdapter(pi: ExtensionAPI, getSkillCatalog: () => SkillCatalog) {
	const loadedSkills = new Map<string, Promise<string>>();
	let pendingSkills: string[] = [];

	function updatePendingSkillWidget(ctx: ExtensionContext): void {
		if (!ctx.hasUI) return;
		if (pendingSkills.length === 0) {
			ctx.ui.setWidget("agent-context.pending-skills", undefined, { placement: "belowEditor" });
			return;
		}
		const count = pendingSkills.length === 1 ? "1 skill pending" : `${pendingSkills.length} skills pending`;
		ctx.ui.setWidget("agent-context.pending-skills", [`[${count}]`], { placement: "belowEditor" });
	}

	function clearPendingSkills(ctx: ExtensionContext): void {
		pendingSkills = [];
		updatePendingSkillWidget(ctx);
	}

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
		clearPendingSkills(ctx);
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
	pi.on("session_tree", (_event, ctx) => {
		restoreLoadedSkills(ctx);
		clearPendingSkills(ctx);
	});

	pi.on("input", async (event, ctx): Promise<InputEventResult> => {
		if (event.source === "extension") return { action: "continue" };

		const catalog = getSkillCatalog();
		const skillInput = parseSkillInput(event.text, catalog);
		if (pendingSkills.length === 0 && !skillInput) return { action: "continue" };

		const branchLoaded = getLoadedSkillNames(ctx.sessionManager.getBranch());
		const loadedNames = new Set([...branchLoaded, ...loadedSkills.keys()]);
		const requestedByName = new Map<string, Skill>();

		for (const name of pendingSkills) {
			const skill = catalog.get(name);
			if (skill && !loadedNames.has(name)) requestedByName.set(name, skill);
		}
		for (const skill of skillInput?.requested ?? []) {
			requestedByName.set(skill.name, skill);
		}

		const requested = [...requestedByName.values()];
		const userText = skillInput?.userText ?? event.text;
		if (requested.length === 0) {
			clearPendingSkills(ctx);
			return { action: "continue" };
		}

		const blocks = await Promise.all(requested.map(loadSkill));
		// Pi only consumes nextTurn messages when a new run starts, not for queued input.
		const delivery = event.streamingBehavior ? undefined : { deliverAs: "nextTurn" as const };
		for (let index = 0; index < requested.length; index++) {
			pi.sendMessage({
				customType: "skill",
				content: blocks[index],
				display: true,
				details: { name: requested[index].name },
			}, delivery);
		}
		clearPendingSkills(ctx);
		return { action: "transform", text: userText, ...(event.images ? { images: event.images } : {}) };
	});

	pi.registerShortcut("ctrl+shift+s", {
		description: "Select skills to load with the next message",
		handler: async (ctx) => {
			if (ctx.mode !== "tui") {
				ctx.ui.notify("Skill selection requires the interactive TUI.", "warning");
				return;
			}

			const branchLoaded = getLoadedSkillNames(ctx.sessionManager.getBranch());
			const loaded = new Set([...branchLoaded, ...loadedSkills.keys()]);
			pendingSkills = pendingSkills.filter((name) => !loaded.has(name));
			await showSkillPicker(ctx, getSkillCatalog().list(), pendingSkills, loaded, (selected) => {
				pendingSkills = selected.filter((name) => !loaded.has(name));
				updatePendingSkillWidget(ctx);
			});
			updatePendingSkillWidget(ctx);
		},
	});

	pi.registerCommand("skills", {
		description: "Show skill model-invocation status",
		handler: async (_args, ctx) => showSkillManager(ctx, getSkillCatalog()),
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
