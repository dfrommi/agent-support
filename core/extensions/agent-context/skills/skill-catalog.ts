import path from "node:path";
import type { ExtensionAPI, Skill } from "@earendil-works/pi-coding-agent";
import { loadSkillMetadata } from "./skill-loader.ts";
import { SkillOverrideManager } from "./skill-override-manager.ts";

/**
 * Session snapshot of all command-backed skills.
 *
 * Command operations use the complete snapshot. Model-invocable filtering is
 * exposed separately so it cannot affect explicit skill invocation.
 */
export class SkillCatalog {
	private constructor(
		private readonly skills: Map<string, Skill>,
		private readonly overrides: SkillOverrideManager,
	) {}

	static async createFromCommands(pi: ExtensionAPI, overrides: SkillOverrideManager): Promise<SkillCatalog> {
		const commands = pi.getCommands().filter((command) => command.source === "skill" && command.name.startsWith("skill:"));
		const skills = await Promise.all(
			commands.map(async (command) => {
				const name = command.name.slice("skill:".length);
				const filePath = command.sourceInfo.path.endsWith(".md") ? command.sourceInfo.path : path.join(command.sourceInfo.path, "SKILL.md");
				const skill: Skill = {
					name,
					description: command.description ?? "",
					filePath,
					baseDir: path.dirname(filePath),
					sourceInfo: command.sourceInfo,
					disableModelInvocation: false,
				};
				const metadata = await loadSkillMetadata(skill);
				return {
					...skill,
					description: command.description ?? metadata.description ?? "",
					disableModelInvocation: metadata["disable-model-invocation"] === true,
				};
			}),
		);
		return new SkillCatalog(new Map(skills.map((skill) => [skill.name, skill])), overrides);
	}

	list(): Skill[] {
		return [...this.skills.values()];
	}

	availableForModel(): Skill[] {
		return this.list().filter((skill) => this.overrides.isModelInvocable(skill)).map((skill) => this.overrides.withEffectiveModelInvocation(skill));
	}

	get(name: string): Skill | undefined {
		return this.skills.get(name);
	}

	names(): Set<string> {
		return new Set(this.skills.keys());
	}
}
