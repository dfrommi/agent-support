import { getSettingsListTheme, type ExtensionCommandContext, type Skill } from "@earendil-works/pi-coding-agent";
import { SettingsList } from "@earendil-works/pi-tui";
import { SkillCatalog } from "./skill-catalog.ts";
import { SkillOverrideManager, type SkillModelInvocationOverride } from "./skill-override-manager.ts";

function renderValue(skill: Skill, override: SkillModelInvocationOverride | undefined): string {
	const effectiveModelInvocable = override ? override === "enabled" : !skill.disableModelInvocation;
	return `${effectiveModelInvocable ? "✓" : "×"} ${override ? "manual" : "default"}`;
}

function renderDescription(skill: Skill): string {
	return `Declared default: ${skill.disableModelInvocation ? "Not model-invocable" : "Model-invocable"}`;
}

function parseOverride(value: string): SkillModelInvocationOverride | undefined {
	if (!value.endsWith("manual")) return undefined;
	return value.startsWith("✓") ? "enabled" : "disabled";
}

export async function showSkillManager(ctx: ExtensionCommandContext, catalog: SkillCatalog, manager: SkillOverrideManager): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify("/skills requires the interactive TUI.", "warning");
		return;
	}

	const skills = catalog.list().sort((left, right) => left.name.localeCompare(right.name));
	await ctx.ui.custom((_tui, _theme, _keybindings, done) => {
		const items = skills.map((skill) => ({
			id: skill.name,
			label: skill.name,
			description: renderDescription(skill),
			currentValue: renderValue(skill, manager.getOverride(skill.name)),
			values: [
				renderValue(skill, undefined),
				renderValue(skill, "enabled"),
				renderValue(skill, "disabled"),
			],
		}));
		const list = new SettingsList(items, 10, getSettingsListTheme(), async (name, value) => {
			const skill = catalog.get(name);
			if (!skill) return;
			const override = parseOverride(value);
			await manager.setOverride(name, override);
			list.updateValue(name, renderValue(skill, override));
		}, () => done(undefined), { enableSearch: true });
		return list;
	}, { overlay: true, overlayOptions: { anchor: "bottom-left", margin: { left: 1, right: 1 } } });
}
