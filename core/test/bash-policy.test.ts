import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI, ToolCallEvent, ToolDefinition } from "@earendil-works/pi-coding-agent";
import register from "../extensions/bash-policy.ts";

function check(command: string) {
	let guard!: (event: ToolCallEvent) => { block: boolean; reason: string } | undefined;
	register({
		on(name: string, handler: typeof guard) {
			if (name === "tool_call") guard = handler;
		},
	} as ExtensionAPI);
	return guard({ type: "tool_call", toolName: "bash", toolCallId: "test", input: { command } });
}

test("shell searches must respect ignore files even inside pipelines and substitutions", () => {
	const blocked = check('echo "$(find . -type f | grep ts)"');
	assert.equal(blocked?.block, true);
	assert.match(blocked!.reason, /fd.*rg/);
});

test("the replacement Bash tool advertises fd and rg and keeps structured results", () => {
	let bash!: ToolDefinition;
	register({
		on(name: string, handler: (event: unknown, ctx: { cwd: string }) => void) {
			if (name === "session_start") handler({}, { cwd: process.cwd() });
		},
		registerTool(tool: ToolDefinition) { bash = tool; },
	} as ExtensionAPI);
	assert.match(bash.promptSnippet!, /\brg\b.*\bfd\b/);
	assert.ok(bash.outputSchema);
});

test("command names in literal searches do not trigger the guard", () => {
	assert.equal(check("fd -e ts | rg 'find|grep'"), undefined);
});
