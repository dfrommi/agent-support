import { test } from "node:test";
import assert from "node:assert/strict";
import type { Skill } from "@earendil-works/pi-coding-agent";
import { activatePendingSkill, deactivatePendingSkill, orderSkillsForPicker } from "./pending-skills.ts";

function skill(name: string): Skill {
	return {
		name,
		description: `${name} description`,
		filePath: `/tmp/${name}/SKILL.md`,
		baseDir: `/tmp/${name}`,
		sourceInfo: { path: `/tmp/${name}/SKILL.md`, source: "test", scope: "temporary", origin: "package" },
		disableModelInvocation: false,
	};
}

test("pending skills use activation order and deactivate by name", () => {
	let pending: string[] = [];
	pending = activatePendingSkill(pending, "discuss");
	pending = activatePendingSkill(pending, "rubber-duck");
	assert.deepEqual(pending, ["discuss", "rubber-duck"]);

	pending = deactivatePendingSkill(pending, "discuss");
	assert.deepEqual(pending, ["rubber-duck"]);

	pending = activatePendingSkill(pending, "discuss");
	assert.deepEqual(pending, ["rubber-duck", "discuss"]);
});

test("picker orders selected skills first and remaining skills alphabetically", () => {
	const ordered = orderSkillsForPicker(
		[skill("zeta"), skill("alpha"), skill("discuss")],
		["discuss", "alpha"],
		new Set(["zeta"]),
	);
	assert.deepEqual(ordered.map((item) => item.name), ["discuss", "alpha", "zeta"]);
});
