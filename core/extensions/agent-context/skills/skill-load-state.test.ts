import assert from "node:assert/strict";
import test from "node:test";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import { getLoadedSkillNames } from "./skill-load-state.ts";

function customSkill(content: string): SessionEntry {
	return {
		type: "custom_message",
		id: "skill-entry",
		parentId: null,
		timestamp: "2025-01-01T00:00:00.000Z",
		customType: "skill",
		content,
		display: true,
		details: { name: "rubber-duck" },
	} as SessionEntry;
}

test("loaded skills follow the active branch and ignore duplicate-only messages", () => {
	assert.deepEqual(getLoadedSkillNames([customSkill("skill instructions")]), new Set(["rubber-duck"]));
	assert.deepEqual(getLoadedSkillNames([]), new Set());
	assert.deepEqual(getLoadedSkillNames([customSkill("Skill already loaded in this session: rubber-duck.")]), new Set());
});

test("successful load_skill results restore state, including older results without details", () => {
	const call: SessionEntry = {
		type: "message",
		id: "assistant-entry",
		parentId: null,
		timestamp: "2025-01-01T00:00:00.000Z",
		message: {
			role: "assistant",
			content: [{ type: "toolCall", id: "call-1", name: "load_skill", arguments: { name: "rubber-duck" } }],
			timestamp: 1,
			api: "test",
			provider: "test",
			model: "test",
			usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
			stopReason: "toolUse",
		},
	} as SessionEntry;
	const result: SessionEntry = {
		type: "message",
		id: "result-entry",
		parentId: "assistant-entry",
		timestamp: "2025-01-01T00:00:01.000Z",
		message: {
			role: "toolResult",
			toolCallId: "call-1",
			toolName: "load_skill",
			content: [{ type: "text", text: "skill instructions" }],
			isError: false,
			timestamp: 2,
		},
	} as SessionEntry;

	assert.deepEqual(getLoadedSkillNames([call, result]), new Set(["rubber-duck"]));

	const resultWithDetails = {
		...result,
		message: { ...(result as Extract<SessionEntry, { type: "message" }>).message, details: { name: "rubber-duck" } },
	} as SessionEntry;
	assert.deepEqual(getLoadedSkillNames([resultWithDetails]), new Set(["rubber-duck"]));

	const duplicateResult = {
		...resultWithDetails,
		message: {
			...(resultWithDetails as Extract<SessionEntry, { type: "message" }>).message,
			content: [{ type: "text", text: "Skill already loaded in this session: rubber-duck." }],
		},
	} as SessionEntry;
	assert.deepEqual(getLoadedSkillNames([duplicateResult]), new Set());
});
