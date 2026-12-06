import { getSettingsListTheme, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { SettingsList } from "@earendil-works/pi-tui";
import { SkillCatalog } from "./skill-catalog.ts";

export async function showSkillManager(ctx: ExtensionCommandContext, catalog: SkillCatalog): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify("/skills requires the interactive TUI.", "warning");
		return;
	}

	const skills = catalog.list().sort((left, right) => left.name.localeCompare(right.name));
	await ctx.ui.custom((_tui, _theme, keybindings, done) => {
		const theme = getSettingsListTheme();
		const items = skills.map((skill) => {
			const status = catalog.getModelInvocationStatus(skill);
			return {
				id: skill.name,
				label: skill.name,
				currentValue: status.modelInvocable ? "Model-invocable" : "Not model-invocable",
				description: status.reasons.length
					? status.reasons.join("; ")
					: "Allowed by SKILL.md metadata and the hard-coded skill list",
			};
		});
		const listTheme = {
			...theme,
			hint: (_text: string) => theme.hint(`  Type to search · ${keybindings.getKeys("tui.select.cancel").join("/")} to close`),
		};
		// No item has values or a submenu, so the list cannot change settings.
		const list = new SettingsList(items, 10, listTheme, () => {}, () => done(undefined), { enableSearch: true });
		return list;
	}, { overlay: true, overlayOptions: { anchor: "bottom-left", margin: { left: 1, right: 1 } } });
}
