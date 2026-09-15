import type { Skill } from "@earendil-works/pi-coding-agent";

/**
 * Immutable lookup of skills for one Pi command snapshot.
 * Pi remains responsible for discovering skills and exposing their commands.
 */
export class SkillCatalog {
	private readonly skills: Map<string, Skill>;

	constructor(skills: readonly Skill[]) {
		this.skills = new Map(skills.map((skill) => [skill.name, skill]));
	}

	list(): Skill[] {
		return [...this.skills.values()];
	}

	get(name: string): Skill | undefined {
		return this.skills.get(name);
	}

	names(): Set<string> {
		return new Set(this.skills.keys());
	}
}
