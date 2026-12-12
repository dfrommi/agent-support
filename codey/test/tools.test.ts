import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";
import { Value } from "typebox/value";
import type { ExtensionAPI, ExtensionToolContext, ToolDefinition } from "@earendil-works/pi-coding-agent";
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

const user: Symbol = { ...declaration("User", 2, 5), kind: "struct" };
const constructor: Symbol = { ...declaration("User", 8, 10), kind: "constructor", containerName: "User", id: "ctor" };
const greet: Symbol = { ...declaration("greet", 12, 14), kind: "method", containerName: "User" };
const format = declaration("format_message", 18, 21);

before(async () => {
	// Seed the session cache so the actual extension runs without starting a language server.
	await getGraph(cwd, async () => ({
		languageId: "rust",
		discoverSourceFiles: async () => [file],
		indexSymbols: async () => [...items, user, constructor, greet, format],
		findUsages: async (s) => {
			if (s === constructor) throw new Error("offline");
			return s === format ? [greet.location, greet.location] : [];
		},
		implementations: async () => [],
		callees: async (s) => s === greet ? [format] : [],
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
	const result = await tool.execute("test", args, undefined, undefined, { cwd: root } as ExtensionToolContext);
	const data = JSON.parse(JSON.stringify(result.structuredContent));
	assert.equal(Value.Check(tool.outputSchema!, data), true);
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

test("code links a declaration to its callers and preserves full vs grouped usage counts", async () => {
	const { data, text } = await call("code", { query: "format_message" });
	assert.equal(data.text, text);
	assert.match(text, /User.greet/);
	assert.equal(data.symbol.file, "src/lib.rs");
	assert.equal(data.match, "exact");
	assert.equal(data.usageCount, 2);
	assert.deepEqual(data.usages, [{ file: "src/lib.rs", line: 12, column: 1, name: "User.greet", kind: "method", count: 2 }]);
	const full = await call("code", { query: "format_message", usages: "full" });
	assert.equal(full.data.usages.length, 2);
	assert.equal(full.data.usages[0].count, 1);
	const caller = await call("code", { query: "src/lib.rs:13" });
	assert.equal(caller.data.symbol.name, "greet");
	assert.deepEqual(caller.data.callees, [data.symbol]);
});

test("file outlines terminate even for constructors named after their type", async () => {
	const { data } = await call("code", { query: "src/lib.rs" });
	assert.equal(data.outline.length, items.length + 4);
	assert.equal(data.outline[1].kind, "constructor");
	const type = await call("code", { query: "User" });
	assert.equal(type.data.members.length, 2);
});

test("missing references, empty references and unavailable references remain distinct", async () => {
	const missing = await call("code", { query: "nonexistent" });
	assert.equal(missing.data.symbol, undefined);
	const empty = await call("code", { query: "greet" });
	assert.deepEqual(empty.data.usages, []);
	const offline = await call("code", { query: "src/lib.rs:9" });
	assert.equal(offline.data.errors.usages, "offline");
	assert.equal(offline.data.usages, undefined);
	assert.equal(offline.data.usageCount, undefined);
	await assert.rejects(call("code", { query: "greet" }, import.meta.dirname), /project|language|Cargo/);
});
