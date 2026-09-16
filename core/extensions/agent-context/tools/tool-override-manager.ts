import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

export type ToolModelInvocationOverride = "disabled";

type StoredOverrides = {
	tools?: Record<string, ToolModelInvocationOverride>;
};

export class ToolOverrideManager {
	private readonly filePath: string;
	private readonly overrides: Map<string, ToolModelInvocationOverride>;

	private constructor(filePath: string, overrides: Map<string, ToolModelInvocationOverride>) {
		this.filePath = filePath;
		this.overrides = overrides;
	}

	static async load(): Promise<ToolOverrideManager> {
		const filePath = path.join(getAgentDir(), "tool-overrides.json");
		try {
			const parsed = JSON.parse(await readFile(filePath, "utf8")) as StoredOverrides;
			const entries = Object.entries(parsed.tools ?? {}).filter(
				(entry): entry is [string, ToolModelInvocationOverride] => entry[1] === "disabled",
			);
			return new ToolOverrideManager(filePath, new Map(entries));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
				console.warn(`Could not read tool overrides: ${error instanceof Error ? error.message : String(error)}`);
			}
			return new ToolOverrideManager(filePath, new Map());
		}
	}

	getOverride(toolName: string): ToolModelInvocationOverride | undefined {
		return this.overrides.get(toolName);
	}

	disabledNames(): ReadonlySet<string> {
		return new Set(this.overrides.keys());
	}

	async setOverride(toolName: string, override: ToolModelInvocationOverride | undefined): Promise<void> {
		if (override === undefined) this.overrides.delete(toolName);
		else this.overrides.set(toolName, override);
		await this.save();
	}

	private async save(): Promise<void> {
		await mkdir(path.dirname(this.filePath), { recursive: true });
		const tools = Object.fromEntries([...this.overrides.entries()].sort(([left], [right]) => left.localeCompare(right)));
		await writeFile(this.filePath, `${JSON.stringify({ tools }, null, 2)}\n`, "utf8");
	}
}
