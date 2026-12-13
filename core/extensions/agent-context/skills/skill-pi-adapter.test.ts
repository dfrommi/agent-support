import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { ExtensionAPI, ExtensionContext, InputEvent, InputEventResult } from "@earendil-works/pi-coding-agent";
import { SkillCatalog } from "./skill-catalog.ts";
import registerSkillPiAdapter from "./skill-pi-adapter.ts";

async function setup(t: TestContext, names: string[]) {
	const dir = await mkdtemp(join(tmpdir(), "agent-context-skills-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const commands = await Promise.all(names.map(async (name): Promise<ReturnType<ExtensionAPI["getCommands"]>[number]> => {
		const path = join(dir, `${name}.md`);
		await writeFile(path, `Instructions for ${name}.\n`);
		return { name: `skill:${name}`, source: "skill", sourceInfo: { path, source: "test", scope: "temporary", origin: "top-level" } };
	}));
	const catalog = await SkillCatalog.createFromCommands({ getCommands: () => commands } as ExtensionAPI);
	const messages: Parameters<ExtensionAPI["sendMessage"]>[] = [];
	let onInput: ((event: InputEvent, ctx: ExtensionContext) => Promise<InputEventResult>) | undefined;
	registerSkillPiAdapter({
		on: (event: string, handler: typeof onInput) => { if (event === "input") onInput = handler; },
		registerMessageRenderer() {},
		registerShortcut() {},
		registerCommand() {},
		registerTool() {},
		sendMessage: (...args: Parameters<ExtensionAPI["sendMessage"]>) => { messages.push(args); },
	} as unknown as ExtensionAPI, () => catalog);
	assert.ok(onInput);
	const handler = onInput;
	const ctx = { hasUI: false, sessionManager: { getBranch: () => [] } } as unknown as ExtensionContext;
	return {
		messages,
		submit: (text: string, images?: InputEvent["images"]) => handler({ type: "input", source: "interactive", text, images }, ctx),
	};
}

test("dollar references schedule separate skill messages after the transformed prompt", async (t) => {
	const { messages, submit } = await setup(t, ["alpha", "beta"]);

	assert.deepEqual(await submit("Use $beta and $alpha"), { action: "transform", text: "Use `beta` and `alpha`" });
	assert.deepEqual(messages.map(([message, options]) => [message.customType, message.details, options]), [
		["skill", { name: "beta" }, { deliverAs: "nextTurn" }],
		["skill", { name: "alpha" }, { deliverAs: "nextTurn" }],
	]);
});

test("a bare slash invocation creates a user prompt and keeps its attachments", async (t) => {
	const { messages, submit } = await setup(t, ["alpha"]);
	const images: InputEvent["images"] = [{ type: "image", mimeType: "image/png", data: "test" }];

	assert.deepEqual(await submit("/skill:alpha   ", images), { action: "transform", text: "Execute skill `alpha`.", images });
	assert.equal(messages.length, 1);
	assert.deepEqual(messages[0][1], { deliverAs: "nextTurn" });
	assert.match(String(messages[0][0].content), /Instructions for alpha\./);
});

test("a slash invocation with arguments keeps the supplied prompt", async (t) => {
	const { messages, submit } = await setup(t, ["alpha"]);

	assert.deepEqual(await submit("/skill:alpha Check this"), { action: "transform", text: "Check this" });
	assert.equal(messages.length, 1);
	assert.deepEqual(messages[0][1], { deliverAs: "nextTurn" });
});
