import path from "node:path";
import { keyHint, type ExtensionAPI, type Skill, type Theme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { SkillCatalog } from "./skill-catalog.ts";
import { loadSkillDocument } from "./skill-loader.ts";
import { renderFullSkill } from "./skill-renderer.ts";

interface SkillReference {
	name: string;
	start: number;
	end: number;
}

function isEscaped(text: string, index: number): boolean {
	let backslashes = 0;
	for (let cursor = index - 1; cursor >= 0 && text[cursor] === "\\"; cursor--) backslashes++;
	return backslashes % 2 === 1;
}

function parseSkillReferences(text: string, knownNames: Set<string>): SkillReference[] {
	const references: SkillReference[] = [];
	let inFence = false;
	let inlineTicks = 0;

	for (let lineStart = 0; lineStart <= text.length;) {
		const newline = text.indexOf("\n", lineStart);
		const lineEnd = newline === -1 ? text.length : newline;
		const line = text.slice(lineStart, lineEnd);
		const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);

		if (fence && inlineTicks === 0) {
			inFence = !inFence;
		} else if (!inFence) {
			for (let cursor = lineStart; cursor < lineEnd; cursor++) {
				if (text[cursor] === "`" && !isEscaped(text, cursor)) {
					const count = text.slice(cursor).match(/^`+/)?.[0].length ?? 1;
					inlineTicks = inlineTicks === 0 ? count : inlineTicks === count ? 0 : inlineTicks;
					cursor += count - 1;
					continue;
				}
				if (text[cursor] !== "$" || inlineTicks > 0 || isEscaped(text, cursor)) continue;

				const previous = text[cursor - 1];
				if (previous && /[\p{L}\p{N}_$]/u.test(previous)) continue;
				let end = cursor + 1;
				while (end < lineEnd && /[a-z0-9_-]/.test(text[end])) end++;
				const name = text.slice(cursor + 1, end);
				if (!/^[a-z0-9][a-z0-9_-]*$/.test(name) || !knownNames.has(name)) continue;
				if (end < lineEnd && /[\p{L}\p{N}_$]/u.test(text[end])) continue;

				references.push({ name, start: cursor, end });
				cursor = end - 1;
			}
		}

		if (newline === -1) break;
		lineStart = newline + 1;
	}
	return references;
}

function skillCompletionPrefix(textBeforeCursor: string): string | undefined {
	const match = /\$([a-z0-9][a-z0-9_-]*)?$/.exec(textBeforeCursor);
	return match ? match[1] ?? "" : undefined;
}

function skillCatalogFromPi(pi: ExtensionAPI): SkillCatalog {
	const skills: Skill[] = [];
	for (const command of pi.getCommands()) {
		if (command.source !== "skill" || !command.name.startsWith("skill:")) continue;
		const name = command.name.slice("skill:".length);
		const filePath = command.sourceInfo.path.endsWith(".md") ? command.sourceInfo.path : path.join(command.sourceInfo.path, "SKILL.md");
		skills.push({
			name,
			description: command.description ?? "",
			filePath,
			baseDir: path.dirname(filePath),
			sourceInfo: command.sourceInfo,
			disableModelInvocation: false,
		});
	}
	return new SkillCatalog(skills);
}

function replaceSkillReferences(text: string, references: SkillReference[], names: Set<string>): string {
	let result = text;
	for (const reference of [...references].sort((left, right) => right.start - left.start)) {
		if (names.has(reference.name)) {
			const replacement = `\`${reference.name}\``;
			result = result.slice(0, reference.start) + replacement + result.slice(reference.end);
		}
	}
	return result;
}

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

export default function registerSkillPiAdapter(pi: ExtensionAPI) {
	pi.registerMessageRenderer("skill", (message, { expanded }, theme) => {
		const details = message.details as { name?: string } | undefined;
		const label = renderSkillLabel(details?.name ?? "skill", theme);
		if (!expanded) return new Text(label, 0, 0);
		const content = typeof message.content === "string" ? message.content : message.content.map((part) => (part.type === "text" ? part.text : "[image]")).join("\n");
		return new Text(`${label}\n${content}`, 0, 0);
	});
	pi.on("session_start", (_event, ctx) => {
		ctx.ui.addAutocompleteProvider((current) => ({
			triggerCharacters: ["$"],
			async getSuggestions(lines, cursorLine, cursorCol, options) {
				const beforeCursor = (lines[cursorLine] ?? "").slice(0, cursorCol);
				const partial = skillCompletionPrefix(beforeCursor);
				if (partial === undefined || options.signal.aborted) return current.getSuggestions(lines, cursorLine, cursorCol, options);
				const catalog = skillCatalogFromPi(pi);
				const items = catalog
					.list()
					.filter((skill) => skill.name.includes(partial))
					.sort(
						(left, right) =>
							Number(!left.name.startsWith(partial)) - Number(!right.name.startsWith(partial)) ||
							left.name.localeCompare(right.name),
					)
					.slice(0, 20)
					.map((skill) => ({ value: `$${skill.name} `, label: `$${skill.name}`, description: skill.description }));
				return items.length === 0 ? current.getSuggestions(lines, cursorLine, cursorCol, options) : { prefix: `$${partial}`, items };
			},
			applyCompletion: (lines, cursorLine, cursorCol, item, prefix) => current.applyCompletion(lines, cursorLine, cursorCol, item, prefix),
		}));
	});

	pi.on("input", async (event) => {
		if (event.source === "extension") return { action: "continue" };
		const native = /^\/skill:([^\s]+)(?:\s+([\s\S]*))?$/.exec(event.text);
		if (!native && !event.text.includes("$")) return { action: "continue" };
		const catalog = skillCatalogFromPi(pi);
		const references = native
			? [{ name: native[1], start: 0, end: native[1].length + 7 }]
			: parseSkillReferences(event.text, catalog.names());
		const requested = [...new Set(references.map((reference) => reference.name))]
			.map((name) => catalog.get(name))
			.filter((skill): skill is NonNullable<typeof skill> => skill !== undefined);
		if (requested.length === 0) return { action: "continue" };

		const blocks = await Promise.all(requested.map(formatSkill));
		const userText = native
			? native[2] ?? ""
			: replaceSkillReferences(event.text, references, new Set(requested.map((skill) => skill.name)));
		for (let index = 0; index < requested.length; index++) {
			await pi.sendMessage({
				customType: "skill",
				content: blocks[index],
				display: true,
				details: { name: requested[index].name },
			}, userText || index < requested.length - 1 ? undefined : { triggerTurn: true });
		}
		if (!userText) return { action: "handled" };
		return { action: "transform", text: userText, ...(event.images ? { images: event.images } : {}) };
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
			const catalog = skillCatalogFromPi(pi);
			const skill = catalog.get(params.name);
			if (!skill) return { content: [{ type: "text", text: `Error: skill not found: ${params.name}` }], details: {}, isError: true };
			try {
				return { content: [{ type: "text", text: await formatSkill(skill) }], details: {} };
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
