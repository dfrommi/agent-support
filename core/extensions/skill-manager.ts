import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { keyHint, type ExtensionAPI, type Skill } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { readMarkdown } from "../lib/read-markdown.ts";

const RESOURCE_DIRECTORIES = ["scripts", "references", "assets"] as const;
type ResourceDirectory = (typeof RESOURCE_DIRECTORIES)[number];

interface SkillReference {
	name: string;
	start: number;
	end: number;
	raw: string;
}

interface SkillEntry extends Skill {
	baseDir: string;
}

async function listFiles(root: string): Promise<string[]> {
	const files: string[] = [];
	async function visit(current: string): Promise<void> {
		let entries;
		try {
			entries = await readdir(current, { withFileTypes: true });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
			throw error;
		}
		for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
			const filePath = path.join(current, entry.name);
			if (entry.isDirectory()) await visit(filePath);
			else if (entry.isFile()) files.push(path.resolve(filePath));
		}
	}
	await visit(root);
	return files;
}

async function findReferencedResources(baseDir: string, skillFilePath: string): Promise<string[]> {
	const candidates = (await listFiles(baseDir)).map((filePath) => ({ filePath, name: path.basename(filePath) }));
	const pending = [path.resolve(skillFilePath)];
	const visitedMarkdown = new Set<string>();
	const referenced = new Set<string>();

	while (pending.length > 0) {
		const markdownPath = pending.pop()!;
		if (visitedMarkdown.has(markdownPath)) continue;
		visitedMarkdown.add(markdownPath);

		let content: string;
		try {
			content = await readFile(markdownPath, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
			throw error;
		}

		for (const candidate of candidates) {
			if (!content.includes(candidate.name)) continue;
			referenced.add(candidate.filePath);
			if (candidate.filePath.toLowerCase().endsWith(".md") && !visitedMarkdown.has(candidate.filePath)) {
				pending.push(candidate.filePath);
			}
		}
	}

	return [...referenced]
		.filter((filePath) => {
			const relative = path.relative(baseDir, filePath).split(path.sep).join("/");
			return RESOURCE_DIRECTORIES.some((directory) => relative.startsWith(`${directory}/`));
		})
		.sort();
}

async function formatResourceBlock(skill: SkillEntry): Promise<string> {
	const files = await findReferencedResources(skill.baseDir, skill.filePath);
	const lines: string[] = [];
	for (const directory of RESOURCE_DIRECTORIES) {
		const tag = directory.slice(0, -1);
		for (const filePath of files) {
			const relative = path.relative(skill.baseDir, filePath).split(path.sep).join("/");
			if (relative.startsWith(`${directory}/`)) lines.push(`<${tag}>${filePath}</${tag}>`);
		}
	}
	return lines.length === 0 ? "" : `<skill_resources>\n${lines.join("\n")}\n</skill_resources>`;
}

async function formatSkill(skill: SkillEntry): Promise<string> {
	const { content } = await readMarkdown(skill.filePath);
	const resources = await formatResourceBlock(skill);
	return `<skill name="${skill.name}" location="${skill.filePath}">\n${content}\n\n${resources}\n</skill>`;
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

				references.push({ name, start: cursor, end, raw: text.slice(cursor, end) });
				cursor = end - 1;
			}
		}

		if (newline === -1) break;
		lineStart = newline + 1;
	}
	return references;
}

function replaceSkillReferences(text: string, references: SkillReference[], names: Set<string>): string {
	let result = text;
	for (const reference of [...references].sort((a, b) => b.start - a.start)) {
		if (names.has(reference.name)) {
			const replacement = `\`$${reference.name}\``;
			result = result.slice(0, reference.start) + replacement + result.slice(reference.end);
		}
	}
	return result;
}

function skillCompletionPrefix(textBeforeCursor: string): string | undefined {
	const match = /\$([a-z0-9][a-z0-9_-]*)?$/.exec(textBeforeCursor);
	return match ? match[1] ?? "" : undefined;
}

function buildSkillRegistry(pi: ExtensionAPI): Map<string, SkillEntry> {
	const registry = new Map<string, SkillEntry>();
	for (const command of pi.getCommands()) {
		if (command.source !== "skill" || !command.name.startsWith("skill:")) continue;
		const name = command.name.slice("skill:".length);
		const filePath = command.sourceInfo.path.endsWith(".md") ? command.sourceInfo.path : path.join(command.sourceInfo.path, "SKILL.md");
		registry.set(name, {
			name,
			description: command.description ?? "",
			filePath,
			baseDir: path.dirname(filePath),
			disableModelInvocation: false,
		});
	}
	return registry;
}

export default function skillManager(pi: ExtensionAPI) {
	let skills = new Map<string, SkillEntry>();

	pi.on("session_start", (_event, ctx) => {
		skills = buildSkillRegistry(pi);
		ctx.ui.addAutocompleteProvider((current) => ({
			triggerCharacters: ["$"],
			async getSuggestions(lines, cursorLine, cursorCol, options) {
				const beforeCursor = (lines[cursorLine] ?? "").slice(0, cursorCol);
				const partial = skillCompletionPrefix(beforeCursor);
				if (partial === undefined || options.signal.aborted) return current.getSuggestions(lines, cursorLine, cursorCol, options);
				const items = [...skills.values()]
					.filter((skill) => skill.name.includes(partial))
					.sort((left, right) => Number(!left.name.startsWith(partial)) - Number(!right.name.startsWith(partial)) || left.name.localeCompare(right.name))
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
		const references = native
			? [{ name: native[1], start: 0, end: native[1].length + 7, raw: `/skill:${native[1]}` }]
			: parseSkillReferences(event.text, new Set(skills.keys()));
		const requested = [...new Set(references.map((reference) => reference.name))]
			.map((name) => skills.get(name))
			.filter((skill): skill is SkillEntry => skill !== undefined);
		if (requested.length === 0) return { action: "continue" };

		const blocks = await Promise.all(requested.map(formatSkill));
		const userText = native ? native[2] ?? "" : replaceSkillReferences(event.text, references, new Set(requested.map((skill) => skill.name)));
		const text = userText ? `${blocks.join("\n\n")}\n\n${userText}` : blocks.join("\n\n");
		return { action: "transform", text, ...(event.images ? { images: event.images } : {}) };
	});

	pi.registerTool({
		name: "load_skill",
		label: "Load Skill",
		description: "Load a skill by its exact name and return its full instructions.",
		promptSnippet: "Load a skill's full instructions by exact name",
		parameters: Type.Object({ name: Type.String({ description: "Exact skill name." }) }),
		renderCall(args, theme) {
			const skillName = typeof args.name === "string" ? args.name : "skill";
			const text =
				theme.fg("customMessageLabel", `${theme.bold("[skill]")} `) +
				theme.fg("customMessageText", skillName) +
				theme.fg("dim", ` (${keyHint("app.tools.expand", "to expand")})`);
			return new Text(text, 0, 0);
		},
		renderResult(result, { expanded, isPartial }, _theme, _context) {
			if (!expanded && !result.isError) return new Text("", 0, 0);
			if (isPartial) return new Text("", 0, 0);
			const text = result.content.filter((block) => block.type === "text").map((block) => block.text).join("\n");
			return new Text(text, 0, 0);
		},
		execute: async (_toolCallId, params) => {
			const skill = skills.get(params.name);
			if (!skill) return { content: [{ type: "text", text: `Error: skill not found: ${params.name}` }], details: {}, isError: true };
			try {
				return { content: [{ type: "text", text: await formatSkill(skill) }], details: {} };
			} catch (error) {
				return { content: [{ type: "text", text: `Error loading skill ${params.name}: ${error instanceof Error ? error.message : String(error)}` }], details: {}, isError: true };
			}
		},
	});
}
