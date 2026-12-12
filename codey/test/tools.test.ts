import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";
import { Value } from "typebox/value";
import type { ExtensionAPI, ExtensionContext, ToolDefinition } from "@earendil-works/pi-coding-agent";
import register from "../index.ts";
import type { Symbol } from "../lib/model.ts";
import { getGraph, resetGraphs } from "../lib/session.ts";

const cwd = path.join(import.meta.dirname, "fixture-rust");
const file = path.join(cwd, "src/lib.rs");
const tools = new Map<string, ToolDefinition>();

function declaration(name: string, line: number, end = line): Symbol {
	const start = { line, column: 1 };
	const range = { start, end: { line: end, column: 40 } };
	return {
		id: name, name, kind: "function", file,
		location: { uri: "file://" + file, range, nameRange: range },
	};
}

const items = Array.from({ length: 43 }, (_, i) => declaration("item" + i, 100 + i));

before(async () => {
	// Seed the session cache so the actual extension runs without starting a language server.
	await getGraph(cwd, async () => ({
		languageId: "rust",
		discoverSourceFiles: async () => [file],
		indexSymbols: async () => items,
		findUsages: async () => [],
		implementations: async () => [],
		callees: async () => [],
		close: async () => {},
	}));
	register({
		registerTool(tool: ToolDefinition) { tools.set(tool.name, tool); },
		on(name: string, handler: (event: unknown, ctx: { cwd: string }) => void) {
			if (name === "session_start") handler({}, { cwd });
		},
	} as ExtensionAPI);
});

after(resetGraphs);

async function call(name: string, args: Record<string, unknown>, root = cwd) {
	const tool = tools.get(name)!;
	const result = await tool.execute("test", args, undefined, undefined, { cwd: root } as ExtensionContext);
	const data = JSON.parse(JSON.stringify(result.structuredContent));
	assert.ok(Value.Check(tool.outputSchema!, data));
	const content = result.content[0];
	assert.equal(content.type, "text");
	return { text: content.text, data };
}

test("search pages cover all ranked matches once and direct output stays bounded", async () => {
	const args = { substrings: ["item"] };
	const first = await call("code_search", args);
	assert.equal(first.data.total, items.length);
	assert.equal(first.data.matches.length, 40);
	assert.match(first.text, /offset=40/);
	const last = await call("code_search", { ...args, offset: first.data.nextOffset });
	assert.equal(last.data.nextOffset, undefined);
	const matches = [...first.data.matches, ...last.data.matches];
	assert.equal(matches.length, items.length);
	assert.deepEqual(new Set(matches.map(s => s.name)), new Set(items.map(s => s.name)));
	for (const match of matches) {
		assert.equal(match.file, "src/lib.rs");
		assert.equal(match.line, items.find(s => s.name === match.name)!.location.nameRange.start.line);
	}
});

test("a miss is a successful empty page, not an infrastructure failure", async () => {
	const args = { substrings: ["notThere"] };
	const { data, text } = await call("code_search", args);
	assert.deepEqual(data, { total: 0, matches: [] });
	assert.match(text, /No symbols/);
	await assert.rejects(call("code_search", args, import.meta.dirname), /project|language|Cargo/);
});
