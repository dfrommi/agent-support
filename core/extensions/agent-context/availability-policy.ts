/** Tools to remove from Pi's active tool set. */
export const DISABLED_TOOLS = [] as const;

/** Skills to keep out of model discovery, in addition to SKILL.md metadata. */
export const DISABLED_SKILL_MODEL_INVOCATION = [
	"create-dashboard",
	"debug-with-grafana",
	"investigate-alert",
	"litellm-models",
	"manage-dashboards",
	"reverse-engineer-anything",
	"review-simplify",
	"wizard",
	"writing-for-agents",
] as const;

const disabledToolNames = new Set<string>(DISABLED_TOOLS);
const disabledSkillNames = new Set<string>(DISABLED_SKILL_MODEL_INVOCATION);

export function isToolDisabled(toolName: string): boolean {
	return disabledToolNames.has(toolName);
}

export interface SkillModelInvocationStatus {
	modelInvocable: boolean;
	reasons: string[];
}

export function getSkillModelInvocationStatus(skillName: string, metadataDisablesInvocation: boolean): SkillModelInvocationStatus {
	const reasons: string[] = [];
	if (metadataDisablesInvocation) reasons.push("Disabled by SKILL.md metadata");
	if (disabledSkillNames.has(skillName)) reasons.push("Disabled by the hard-coded skill list");
	return { modelInvocable: reasons.length === 0, reasons };
}

export function filterDisabledTools(toolNames: readonly string[], disabledNames: ReadonlySet<string>): string[] {
	return toolNames.filter((name) => !disabledNames.has(name));
}
