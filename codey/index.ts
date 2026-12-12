import { existsSync } from "node:fs";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { getGraph, resetGraphs } from "./lib/session.ts";
import { detectLanguage } from "./languages/detect.ts";
import { exploreResult, searchPage } from "./render.ts";

const ROOT_MARKER_FILES = ["Cargo.toml", "pom.xml", "build.gradle", "build.gradle.kts"];

// Must stay in sync with the SymbolKind union in lib/model.ts.
const symbolKindType = Type.Union([
	Type.Literal("class"),
	Type.Literal("interface"),
	Type.Literal("enum"),
	Type.Literal("struct"),
	Type.Literal("trait"),
	Type.Literal("module"),
	Type.Literal("method"),
	Type.Literal("constructor"),
	Type.Literal("field"),
	Type.Literal("function"),
	Type.Literal("variable"),
	Type.Literal("constant"),
	Type.Literal("enum_member"),
	Type.Literal("macro"),
	Type.Literal("type"),
]);

const symbolRefType = Type.Object({
	name: Type.String(),
	kind: Type.String(),
	file: Type.String(),
	line: Type.Integer(),
	endLine: Type.Integer(),
	container: Type.Optional(Type.String()),
	package: Type.Optional(Type.String()),
	signature: Type.Optional(Type.String()),
	aliases: Type.Optional(Type.Array(Type.String())),
});

function hasProjectMarker(cwd: string): boolean {
	return ROOT_MARKER_FILES.some((file) => existsSync(path.join(cwd, file)));
}

async function warmup(root: string, onError: (message: string) => void): Promise<void> {
	try {
		await getGraph(root, detectLanguage(root).factory);
	} catch (e) {
		onError(`code-graph: failed to index ${root} — ${(e as Error).message}`);
	}
}

export default function codeGraphExtension(pi: ExtensionAPI) {
	let registered = false;

	pi.on("session_start", (_event, ctx) => {
		if (!hasProjectMarker(ctx.cwd)) return;

		if (!registered) {
			registered = true;
			pi.registerTool({
				name: "code",
				label: "Code",
				description:
					"One call for a symbol, file, or location: returns source/members, Callees (what it calls), Callers/Usages (who calls it), and Implementations/Subclasses/Overrides. " +
					"Callers/Usages render as a ranked sample by default; pass usages='full' for the complete list.",
				promptSnippet: "Look up a symbol, file, or location: source + members + callees + callers + implementations in one call",
				promptGuidelines: [
					"Prefer code for indexed symbols, file outlines, and file:line lookups. Qualify ambiguous names with Container.member or Type::member.",
				],
				parameters: Type.Object({
					query: Type.String({
						description: "Symbol name ('UserService', 'UserService.findUser', Rust 'User::new'), file path ('src/.../User.java'), or location ('UserService.java:14', 'UserService:14', 'UserService.java:14-20'); a location resolves to the enclosing method.",
					}),
					scope: Type.Optional(Type.Union([Type.Literal("main"), Type.Literal("test"), Type.Literal("all")], { description: "main/test/all; default all." })),
					usages: Type.Optional(Type.Union([Type.Literal("summary"), Type.Literal("full")], { description: "summary (default) shows a ranked sample of callers/usages; full lists every call site." })),
				}),
				outputSchema: Type.Object({
					text: Type.String(),
					symbol: Type.Optional(symbolRefType),
					match: Type.Optional(Type.String()),
					outOfScope: Type.Optional(Type.Boolean()),
					outline: Type.Optional(Type.Array(symbolRefType)),
					members: Type.Optional(Type.Array(symbolRefType)),
					callees: Type.Optional(Type.Array(symbolRefType)),
					implementations: Type.Optional(Type.Array(symbolRefType)),
					usageCount: Type.Optional(Type.Integer()),
					usages: Type.Optional(Type.Array(Type.Object({
						file: Type.String(), line: Type.Integer(), column: Type.Integer(),
						name: Type.Optional(Type.String()), kind: Type.Optional(Type.String()), count: Type.Integer(),
					}))),
					errors: Type.Optional(Type.Object({
						callees: Type.Optional(Type.String()),
						implementations: Type.Optional(Type.String()),
						usages: Type.Optional(Type.String()),
					})),
				}),
				execute: async (_toolCallId, params, _signal, _onUpdate, ctx) => {
					const result = await exploreResult(ctx.cwd, params.query, params.scope, params.usages);
					return { content: [{ type: "text", text: result.text }], structuredContent: result, details: {} };
				},
			});

			pi.registerTool({
				name: "code_search",
				label: "Code Search",
				description:
					"Find symbols by name substring. Optional includeKinds/excludeKinds, path glob, and scope. " +
					"Returns ranked matches with kind, container, file:line, signature. Use to discover a name, then call code(name).",
				promptSnippet: "Discover symbols by substring, kind, path, or scope",
				promptGuidelines: [
					"Prefer code_search to discover indexed symbols. Use rg for literals, patterns, and unindexed files.",
				],
				parameters: Type.Object({
					substrings: Type.Array(Type.String(), {
						description: "Case-insensitive substrings (OR'd); a symbol matches if any appears in its name or 'Container.member' name.",
					}),
					includeKinds: Type.Optional(Type.Array(symbolKindType, { description: "Only return these kinds." })),
					excludeKinds: Type.Optional(Type.Array(symbolKindType, { description: "Exclude these kinds; wins over includeKinds." })),
					scope: Type.Optional(Type.Union([Type.Literal("main"), Type.Literal("test"), Type.Literal("all")], { description: "main/test/all; default all." })),
					path: Type.Optional(Type.String({ description: "Glob on the project-relative or absolute file path (e.g. 'src/main/**')." })),
					offset: Type.Optional(Type.Integer({ minimum: 0, description: "Skip this many ranked results (default 0, page size 40)." })),
				}),
				outputSchema: Type.Object({
					matches: Type.Array(symbolRefType),
					total: Type.Integer(),
					nextOffset: Type.Optional(Type.Integer()),
				}),
				execute: async (_toolCallId, params, _signal, _onUpdate, ctx) => {
					const { text, ...structuredContent } = await searchPage(ctx.cwd, params);
					return { content: [{ type: "text", text }], structuredContent, details: {} };
				},
			});
		}

		void warmup(ctx.cwd, (message) => {
			console.error(message);
			if (ctx.hasUI) ctx.ui.notify(message, "error");
		});
	});

	pi.on("session_shutdown", () => {
		void resetGraphs();
	});
}
