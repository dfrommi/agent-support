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
    "When a listed skill applies to the task, load it with `load_skill` before acting. Load each skill only once per conversation.", 
    "Resolve relative paths in its instructions from the returned `base_dir`, not from the project directory."
	];
	if (visibleSkills.length === 0) return lines.join("\n");

	lines.push("", "<available_skills>");
	for (const skill of visibleSkills) {
		lines.push(`  <skill name="${skill.name}">`);
		lines.push(`    ${skill.description.trim()}`);
		lines.push("  </skill>");
	}
	lines.push("</available_skills>");
	return lines.join("\n");
}

export function renderFullSkill(skill: Skill, content: string): string {
	return `<skill name="${skill.name}" base_dir="${skill.baseDir}">\n${content}\n</skill>`;
}
