/**
 * Bash policy for the core package:
 * - Rewrites the bash tool prompt to prefer gitignore-aware binaries.
 * - Blocks bash commands that invoke find or grep.
 */
import { createBashToolDefinition, isToolCallEventType, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { parse } from "unbash";

/** Word-boundary-safe swap so "finding"/"grepping" are never rewritten. */
function swapCommandNames(text: string): string {
	return text.replace(/\bfind\b/g, "fd").replace(/\bgrep\b/g, "rg");
}

/** Binary names to block, mapped to their gitignore-aware replacements. */
const PREFERRED_ALTERNATIVES: Record<string, string> = {
	find: "fd",
	grep: "rg",
};

/**
 * Names of discouraged binaries invoked anywhere in the command.
 *
 * unbash materializes `Word.parts` and nested scripts inside expansions via lazy
 * getters, which a plain `Object.values` walk over the live AST would skip.
 * Round-tripping through JSON exposes them, so one trivial recursion finds every
 * `Command` node (pipes, &&, subshells, command/process substitution, ...).
 */
function usedDiscouragedCommands(command: string): string[] {
	const names = new Set<string>();
	collectCommandNames(JSON.parse(JSON.stringify(parse(command))), names);
	return Object.keys(PREFERRED_ALTERNATIVES).filter((name) => names.has(name));
}

/** Collect `name.value` from every `Command` node in a plain JSON AST. */
function collectCommandNames(node: unknown, names: Set<string>): void {
	if (node === null || typeof node !== "object") return;
	const record = node as { type?: string; name?: { value?: string } };
	if (record.type === "Command" && record.name?.value) names.add(record.name.value);
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) {
			for (const item of value) collectCommandNames(item, names);
		} else if (value !== null && typeof value === "object") {
			collectCommandNames(value, names);
		}
	}
}

function buildBlockReason(used: string[]): string {
	const quoted = used.map((name) => `'${name}'`).join(" and ");
	const alts = used.map((name) => `'${PREFERRED_ALTERNATIVES[name]}'`).join(" and ");
	return `Blocked ${quoted}. Use ${alts} instead (faster, .gitignore-aware). Re-run the equivalent command with ${alts}.`;
}

export default function bashPolicy(pi: ExtensionAPI) {
	// Block find and grep before they run, forcing the gitignore-aware
	// alternatives the prompt already recommends.
	pi.on("tool_call", (event) => {
		if (!isToolCallEventType("bash", event)) return undefined;
		const command = event.input.command;
		if (typeof command !== "string") return undefined;
		let used: string[];
		try {
			used = usedDiscouragedCommands(command);
		} catch {
			// Unparseable command — fail open rather than blocking it.
			return undefined;
		}
		return used.length === 0
			? undefined
			: { block: true, reason: buildBlockReason(used) };
	});

	pi.on("session_start", (_event, ctx) => {
		const bash = createBashToolDefinition(ctx.cwd);
		pi.registerTool({
			...bash,
			promptSnippet: bash.promptSnippet ? swapCommandNames(bash.promptSnippet) : bash.promptSnippet,
			promptGuidelines: bash.promptGuidelines?.map(swapCommandNames),
		});
	});
}
