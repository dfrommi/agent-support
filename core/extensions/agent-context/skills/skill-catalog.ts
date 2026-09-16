import type { Skill } from "@earendil-works/pi-coding-agent";
import type { SkillModelInvocationOverride } from "./skill-overrides.ts";

export type ManagedSkill = Skill & {
	declaredDisableModelInvocation: boolean;
	override?: SkillModelInvocationOverride;
};

/**
 * Immutable lookup of skills for one Pi command snapshot.
 * Pi remains responsible for discovering skills and exposing their commands.
 */
export class SkillCatalog {
	private readonly skills: Map<string, ManagedSkill>;

	constructor(skills: readonly ManagedSkill[]) {
		this.skills = new Map(skills.map((skill) => [skill.name, skill]));
	}

	list(): ManagedSkill[] {
		return [...this.skills.values()];
	}

	get(name: string): ManagedSkill | undefined {
		return this.skills.get(name);
	}

	names(): Set<string> {
		return new Set(this.skills.keys());
	}
}
