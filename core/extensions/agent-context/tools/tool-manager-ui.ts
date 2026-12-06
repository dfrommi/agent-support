import { getSettingsListTheme, type ExtensionCommandContext, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { SettingsList } from "@earendil-works/pi-tui";
import { ToolCatalog } from "./tool-catalog.ts";

export async function showToolManager(ctx: ExtensionCommandContext, catalog: ToolCatalog): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify("/tools requires the interactive TUI.", "warning");
		return;
	}

	const tools = catalog.getAllTools().sort((left, right) => left.name.localeCompare(right.name));
	await ctx.ui.custom((_tui, _theme, keybindings, done) => {
		const theme = getSettingsListTheme();
		const items = tools.map((tool) => {
			const availability = catalog.getAvailability(tool.name);
			return {
				id: tool.name,
				label: tool.name,
				currentValue: availability.enabled ? "Enabled" : "Disabled",
				description: `${availability.reasons.join("; ")} — ${tool.description}`,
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

export default function registerToolManager(pi: ExtensionAPI, getToolCatalog: () => ToolCatalog): void {
	pi.registerCommand("tools", {
		description: "Show tool availability",
		handler: async (_args, ctx) => showToolManager(ctx, getToolCatalog()),
	});
}
