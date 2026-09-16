import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAgentDir, type Skill } from "@earendil-works/pi-coding-agent";

export type SkillModelInvocationOverride = "enabled" | "disabled";

export interface SkillInvocationState {
	defaultModelInvocable: boolean;
	effectiveModelInvocable: boolean;
	override?: SkillModelInvocationOverride;
}

type StoredOverrides = {
	skills?: Record<string, SkillModelInvocationOverride>;
};

export class SkillOverrideManager {
	private readonly filePath: string;
	private readonly overrides: Map<string, SkillModelInvocationOverride>;

	private constructor(filePath: string, overrides: Map<string, SkillModelInvocationOverride>) {
		this.filePath = filePath;
		this.overrides = overrides;
	}

	static async load(): Promise<SkillOverrideManager> {
		const filePath = path.join(getAgentDir(), "skill-overrides.json");
		try {
			const parsed = JSON.parse(await readFile(filePath, "utf8")) as StoredOverrides;
			const entries = Object.entries(parsed.skills ?? {}).filter(
				(entry): entry is [string, SkillModelInvocationOverride] => entry[1] === "enabled" || entry[1] === "disabled",
			);
			return new SkillOverrideManager(filePath, new Map(entries));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
				console.warn(`Could not read skill overrides: ${error instanceof Error ? error.message : String(error)}`);
			}
			return new SkillOverrideManager(filePath, new Map());
		}
	}

	getOverride(skillName: string): SkillModelInvocationOverride | undefined {
		return this.overrides.get(skillName);
	}

	getState(skill: Skill): SkillInvocationState {
		const override = this.getOverride(skill.name);
		const defaultModelInvocable = !skill.disableModelInvocation;
		return {
			defaultModelInvocable,
			effectiveModelInvocable: override ? override === "enabled" : defaultModelInvocable,
			override,
		};
	}

	isModelInvocable(skill: Skill): boolean {
		return this.getState(skill).effectiveModelInvocable;
	}

	withEffectiveModelInvocation(skill: Skill): Skill {
		return { ...skill, disableModelInvocation: !this.isModelInvocable(skill) };
	}

	async setOverride(skillName: string, override: SkillModelInvocationOverride | undefined): Promise<void> {
		if (override === undefined) this.overrides.delete(skillName);
		else this.overrides.set(skillName, override);
		await this.save();
	}

	private async save(): Promise<void> {
		await mkdir(path.dirname(this.filePath), { recursive: true });
		const skills = Object.fromEntries([...this.overrides.entries()].sort(([left], [right]) => left.localeCompare(right)));
		await writeFile(this.filePath, `${JSON.stringify({ skills }, null, 2)}\n`, "utf8");
	}
}
