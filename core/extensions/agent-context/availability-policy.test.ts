import assert from "node:assert/strict";
import test from "node:test";
import {
	DISABLED_SKILL_MODEL_INVOCATION,
	DISABLED_TOOLS,
	filterDisabledTools,
	getSkillModelInvocationStatus,
	isToolDisabled,
} from "./availability-policy.ts";

test("tool restrictions only remove names in the deny-list", () => {
	assert.deepEqual(filterDisabledTools(["read", "bash", "edit"], new Set(["bash"])), ["read", "edit"]);
	assert.deepEqual(DISABLED_TOOLS, []);
	assert.equal(isToolDisabled("bash"), false);
});

test("hard-coded skill restrictions disable model invocation", () => {
	for (const name of DISABLED_SKILL_MODEL_INVOCATION) {
		assert.equal(getSkillModelInvocationStatus(name, false).modelInvocable, false);
	}
});

test("hard-coded skill restrictions combine with SKILL.md metadata", () => {
	assert.deepEqual(getSkillModelInvocationStatus("ordinary-skill", true), {
		modelInvocable: false,
		reasons: ["Disabled by SKILL.md metadata"],
	});
	assert.deepEqual(getSkillModelInvocationStatus("create-dashboard", true), {
		modelInvocable: false,
		reasons: ["Disabled by SKILL.md metadata", "Disabled by the hard-coded skill list"],
	});
	assert.equal(getSkillModelInvocationStatus("ordinary-skill", false).modelInvocable, true);
});
