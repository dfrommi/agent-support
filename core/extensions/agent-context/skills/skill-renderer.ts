import path from "node:path";
import type { Skill } from "@earendil-works/pi-coding-agent";
import type { SkillDocument } from "./skill-loader.ts";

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
	if (visibleSkills.length === 0) return "";

	const lines = ["<available_skills>"];
	for (const skill of visibleSkills) {
		lines.push("  <skill>");
		lines.push(`    <name>${escapeXml(skill.name)}</name>`);
		lines.push(`    <description>${escapeXml(skill.description)}</description>`);
		lines.push("  </skill>");
	}
	lines.push("</available_skills>");
	return lines.join("\n");
}

export function renderFullSkill(skill: Skill, document: SkillDocument): string {
	const lines: string[] = [`<skill name="${skill.name}" location="${skill.filePath}">`, document.content];

	const resources: string[] = [`<skill_file>${escapeXml(skill.filePath)}</skill_file>`];
	for (const directory of ["scripts", "references", "assets"] as const) {
		const tag = directory.slice(0, -1);
		for (const filePath of document.resourceFiles) {
			const relative = path.relative(skill.baseDir, filePath).split(path.sep).join("/");
			if (relative.startsWith(`${directory}/`)) resources.push(`<${tag}>${filePath}</${tag}>`);
		}
	}

	lines.push("", `<skill_resources>`, ...resources, "</skill_resources>");
	lines.push("</skill>");
	return lines.join("\n");
}
