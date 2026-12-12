import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import type { BeforeAgentStartEvent, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import register from "../extensions/agent-context/prompt/system-prompt.ts";
import type { SkillCatalog } from "../extensions/agent-context/skills/skill-catalog.ts";
import type { ToolCatalog } from "../extensions/agent-context/tools/tool-catalog.ts";

function session() {
	let start!: (event: BeforeAgentStartEvent, ctx: ExtensionContext) => Promise<void>;
	register(
		{ on(_event: string, handler: typeof start) { start = handler; } } as ExtensionAPI,
		() => ({ availableForModel: () => [], get: () => ({ name: "pi-context" }) }) as unknown as SkillCatalog,
		() => ({ enforcePolicy() {}, filterDisabledNames: (names: string[]) => names }) as ToolCatalog,
	);

	return async (id?: string, selectedTools = ["read", "edit", "codemode", "load_skill"]) => {
const options: BeforeAgentStartEvent["systemPromptOptions"] = {
			cwd: process.cwd(),
			hiddenTools: [],
			toolSnippets: {},
			promptGuidelines: [],
			appendSystemPrompt: "",
			contextFiles: [],
			skills: [],
			selectedTools,
			sections: { project: "keep me" },
			toolGuidelines: {
				read: ["Use read to examine files instead of cat or sed.", "Custom rule"],
				edit: ["Guard edits"],
				codemode: ["Use codemode to batch independent calls."],
			},
		};
		await start({ systemPromptOptions: options } as BeforeAgentStartEvent, { model: id ? { id } : undefined } as ExtensionContext);
		return options;
	};
}

test("switching models in one session changes guidance without changing tools or safeguards", async () => {
	const start = session();
	const guided = await start("gpt-6-luna");
	const autonomous = await start("gpt-6.3-astra");
	assert.notEqual(guided.sections.execution, autonomous.sections.execution);
	assert.deepEqual(autonomous.selectedTools, guided.selectedTools);
	assert.deepEqual(autonomous.toolGuidelines.read, ["Custom rule"]);
	assert.deepEqual(autonomous.toolGuidelines.codemode, []);
	assert.deepEqual(autonomous.toolGuidelines.edit, ["Guard edits"]);
	assert.equal(autonomous.sections.project, "keep me");
	assert.match(autonomous.sections["tool-use"], /MUST use `fd` and `rg`/);
	assert.match(guided.sections.docs, /load the `pi-context` skill/);
	assert.equal(guided.toolGuidelines.read.length, 2);
	assert.deepEqual(await start("gpt-6-luna"), guided);
	assert.deepEqual(await start("unknown"), guided);
	assert.deepEqual(await start(), guided);
});

test("Pi docs remain reachable without the skill tool", async () => {
	const { sections } = await session()("gpt-6-luna", ["read"]);
	const file = sections.docs.match(/read `([^`]+)`/)?.[1];
	assert.ok(file && existsSync(file), sections.docs);
});
