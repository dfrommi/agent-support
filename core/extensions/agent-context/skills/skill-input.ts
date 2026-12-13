import type { Skill } from "@earendil-works/pi-coding-agent";
import { SkillCatalog } from "./skill-catalog.ts";

export interface SkillCompletionItem {
	value: string;
	label: string;
	description: string;
}

export interface SkillCompletions {
	prefix: string;
	items: SkillCompletionItem[];
}

export interface ParsedSkillInput {
	requested: Skill[];
	userText: string;
}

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

export function getSkillCompletions(textBeforeCursor: string, catalog: SkillCatalog): SkillCompletions | undefined {
	const partial = skillCompletionPrefix(textBeforeCursor);
	if (partial === undefined) return undefined;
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
	return items.length === 0 ? undefined : { prefix: `$${partial}`, items };
}

export function parseSkillInput(text: string, catalog: SkillCatalog): ParsedSkillInput | undefined {
	const native = /^\/skill:([^\s]+)(?:\s+([\s\S]*))?$/.exec(text);
	if (!native && !text.includes("$")) return undefined;

	const references = native
		? [{ name: native[1], start: 0, end: native[1].length + 7 }]
		: parseSkillReferences(text, catalog.names());
	const requested = [...new Set(references.map((reference) => reference.name))]
		.map((name) => catalog.get(name))
		.filter((skill): skill is NonNullable<typeof skill> => skill !== undefined);
	if (requested.length === 0) return undefined;

	if (native) {
		const args = native[2];
		return { requested, userText: args?.trim() ? args : `Execute skill \`${native[1]}\`.` };
	}

	return {
		requested,
		userText: replaceSkillReferences(text, references, new Set(requested.map((skill) => skill.name))),
	};
}
