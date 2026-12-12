import type { Skill } from "@earendil-works/pi-coding-agent";

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export function renderAvailableSkills(skills: readonly Skill[]): string {
	const visibleSkills = skills.filter((skill) => !skill.disableModelInvocation);
	const lines = [
		"When a listed skill matches the task, use `load_skill` to load its instructions. Also load a skill when the user asks for it by name, even if it is not listed.",
		"Load each skill only once per conversation.",
		"After loading a skill, use its returned `base_dir` for relative paths. Run `$BASE_DIR/<relative-path>`; do not resolve paths from the project directory.",
	];
	if (visibleSkills.length === 0) return lines.join("\n");

	lines.push("", "<available_skills>");
	for (const skill of visibleSkills) {
		lines.push(`  <skill name="${skill.name}">`);
		lines.push(`    ${escapeXml(skill.description)}`);
		lines.push("  </skill>");
	}
	lines.push("</available_skills>");
	return lines.join("\n");
}

export function renderFullSkill(skill: Skill, content: string): string {
	return `<skill name="${skill.name}" base_dir="${skill.baseDir}">\n${content}\n</skill>`;
}
