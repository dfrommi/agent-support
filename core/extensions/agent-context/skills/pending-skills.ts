import type { Skill } from "@earendil-works/pi-coding-agent";

export function activatePendingSkill(selected: readonly string[], name: string): string[] {
	if (selected.includes(name)) return [...selected];
	return [...selected, name];
}

export function deactivatePendingSkill(selected: readonly string[], name: string): string[] {
	return selected.filter((selectedName) => selectedName !== name);
}

export function orderSkillsForPicker(
	skills: readonly Skill[],
	selected: readonly string[],
	loaded: ReadonlySet<string>,
): Skill[] {
	const skillsByName = new Map(skills.map((skill) => [skill.name, skill]));
	const selectedSkills = selected
		.map((name) => skillsByName.get(name))
		.filter((skill): skill is Skill => skill !== undefined);
	const selectedNames = new Set(selectedSkills.map((skill) => skill.name));
	const remaining = skills
		.filter((skill) => !selectedNames.has(skill.name))
		.sort((left, right) => {
			const loadedDifference = Number(loaded.has(left.name)) - Number(loaded.has(right.name));
			return loadedDifference || left.name.localeCompare(right.name);
		});
	return [...selectedSkills, ...remaining];
}
