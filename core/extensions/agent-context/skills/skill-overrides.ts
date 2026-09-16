import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

export type SkillModelInvocationOverride = "enabled" | "disabled";

type StoredOverrides = {
	skills?: Record<string, SkillModelInvocationOverride>;
};

export class SkillOverrides {
	private readonly filePath: string;
	private overrides: Map<string, SkillModelInvocationOverride> = new Map();

	private constructor(filePath: string, overrides: Map<string, SkillModelInvocationOverride>) {
		this.filePath = filePath;
		this.overrides = overrides;
	}

	static async load(): Promise<SkillOverrides> {
		const filePath = path.join(getAgentDir(), "skill-overrides.json");
		try {
			const parsed = JSON.parse(await readFile(filePath, "utf8")) as StoredOverrides;
			const entries = Object.entries(parsed.skills ?? {}).filter(
				(entry): entry is [string, SkillModelInvocationOverride] => entry[1] === "enabled" || entry[1] === "disabled",
			);
			return new SkillOverrides(filePath, new Map(entries));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
				console.warn(`Could not read skill overrides: ${error instanceof Error ? error.message : String(error)}`);
			}
			return new SkillOverrides(filePath, new Map());
		}
	}

	get(name: string): SkillModelInvocationOverride | undefined {
		return this.overrides.get(name);
	}

	set(name: string, value: SkillModelInvocationOverride | undefined): void {
		if (value === undefined) this.overrides.delete(name);
		else this.overrides.set(name, value);
	}

	async save(): Promise<void> {
		await mkdir(path.dirname(this.filePath), { recursive: true });
		const skills = Object.fromEntries([...this.overrides.entries()].sort(([left], [right]) => left.localeCompare(right)));
		await writeFile(this.filePath, `${JSON.stringify({ skills }, null, 2)}\n`, "utf8");
	}
}
