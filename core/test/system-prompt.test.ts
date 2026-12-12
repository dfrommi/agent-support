import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import type { BeforeAgentStartEvent, ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import register, { selectSectionFiles } from "../extensions/agent-context/prompt/system-prompt.ts";
import type { SkillCatalog } from "../extensions/agent-context/skills/skill-catalog.ts";
import type { ToolCatalog } from "../extensions/agent-context/tools/tool-catalog.ts";

test("any section can have a profile override, a shared fallback, or just one profile", () => {
	const files = [
		"profiles/03_review.guided.md",
		"profiles/02_role.autonomous.md",
		"02_role.md",
		"01_communication.md",
	];
	assert.deepEqual([...selectSectionFiles(files, "autonomous")], [
		["communication", "01_communication.md"],
		["role", "profiles/02_role.autonomous.md"],
	]);
	assert.deepEqual([...selectSectionFiles(files, "guided")], [
		["communication", "01_communication.md"],
		["role", "02_role.md"],
		["review", "profiles/03_review.guided.md"],
	]);
	assert.throws(() => selectSectionFiles(["profiles/02_role.guied.md"], "guided"), /Invalid/);
});

function session() {
	let start!: (event: BeforeAgentStartEvent, ctx: ExtensionContext) => Promise<void>;
	register(
		{ on(_event: string, handler: typeof start) { start = handler; } } as ExtensionAPI,
		() => ({ availableForModel: () => [], get: () => ({ name: "pi-context" }) }) as unknown as SkillCatalog,
		() => ({ enforcePolicy() {}, filterDisabledNames: (names: string[]) => names }) as ToolCatalog,
	);

	const tools = ["bash", "read", "edit", "write", "undo", "codemode", "job", "code", "code_search", "ask_user_question", "load_skill", "new_tool"];
	return async (id?: string, overrides: Partial<BeforeAgentStartEvent["systemPromptOptions"]> = {}) => {
		const options: BeforeAgentStartEvent["systemPromptOptions"] = {
			cwd: process.cwd(),
			hiddenTools: [],
			toolSnippets: {},
			promptGuidelines: ["Shared non-tool rule"],
			appendSystemPrompt: "",
			contextFiles: [],
			skills: [],
			selectedTools: tools,
			sections: { project: "keep me" },
			toolGuidelines: Object.fromEntries(tools.map(name => [name, [`Guidance from [${name}]`]])),
			...overrides,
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
	assert.deepEqual(autonomous.toolGuidelines, guided.toolGuidelines);
	assert.equal(autonomous.sections.rules, guided.sections.rules);
	assert.match(guided.sections.rules, /undo.*last edit/i);
	assert.match(guided.sections.rules, /job.*wait/i);
	assert.doesNotMatch(guided.sections.rules, /Guidance from \[(read|edit|write|undo|codemode|job)\]/);
	for (const { sections, toolGuidelines } of [autonomous, guided]) {
		for (const name of ["code", "code_search", "ask_user_question"]) {
			assert.ok(sections.rules.includes(`Guidance from [${name}]`));
		}
		assert.match(sections.rules, /Shared non-tool rule/);
		assert.doesNotMatch(sections.rules, /new_tool/);
		assert.deepEqual(toolGuidelines.new_tool, ["Guidance from [new_tool]"]);
		assert.match(sections.rules, /api\(/);
	}
	assert.equal(autonomous.sections.project, "keep me");
	assert.match(autonomous.sections["tool-use"], /MUST use `fd` and `rg`/);
	assert.match(guided.sections.docs, /load the `pi-context` skill/);
	assert.deepEqual(await start("gpt-6-luna"), guided);
	assert.deepEqual(await start("unknown"), guided);
	assert.deepEqual(await start(), guided);
});

test("omit hidden and inactive tools, including the discovery hint without codemode", async () => {
	const { sections } = await session()("gpt-6-luna", {
		selectedTools: ["edit", "undo", "code", "new_tool"],
		hiddenTools: ["edit", "undo"],
	});
	assert.match(sections.rules, /\[code\]/);
	assert.doesNotMatch(sections.rules, /\b(edit|undo|job|codemode)\b|\[code_search\]|api\(/);
});

test("recovery guidance is available even when the tool supplies no prompt guidelines", async () => {
	const { sections } = await session()("gpt-6.3-astra", { selectedTools: ["undo"], toolGuidelines: {} });
	assert.match(sections.rules, /undo.*last edit/i);
	assert.doesNotMatch(sections.rules, /replaceAll|api\(/);
});

test("respect a custom prompt or an explicit rules section from another extension", async () => {
	const start = session();
	assert.equal((await start("gpt-6-luna", { customPrompt: "custom" })).sections.rules, undefined);
	const { sections } = await start("gpt-6.3-astra", { sections: { rules: "already supplied" } });
	assert.equal(sections.rules, "already supplied");
});

test("Pi docs remain reachable without the skill tool", async () => {
	const { sections } = await session()("gpt-6-luna", { selectedTools: ["read"] });
	const file = sections.docs.match(/read `([^`]+)`/)?.[1];
	assert.ok(file && existsSync(file), sections.docs);
});
