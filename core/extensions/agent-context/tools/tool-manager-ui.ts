import { getSettingsListTheme, type ExtensionCommandContext, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { SettingsList } from "@earendil-works/pi-tui";
import { ToolCatalog } from "./tool-catalog.ts";
import type { ToolModelInvocationOverride } from "./tool-override-manager.ts";

function renderDefaultValue(isModelInvocable: boolean): string {
	return `${isModelInvocable ? "✓" : "×"} default`;
}

function renderDisabledValue(): string {
	return "× manual";
}

function parseOverride(value: string): ToolModelInvocationOverride | undefined {
	return value.endsWith("manual") ? "disabled" : undefined;
}

function renderCurrentValue(toolName: string, catalog: ToolCatalog): string {
	return catalog.getOverride(toolName) ? renderDisabledValue() : renderDefaultValue(catalog.isDefaultEnabled(toolName));
}

export async function showToolManager(ctx: ExtensionCommandContext, catalog: ToolCatalog): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify("/tools requires the interactive TUI.", "warning");
		return;
	}

	const tools = catalog.getAllTools().sort((left, right) => left.name.localeCompare(right.name));
	await ctx.ui.custom((_tui, _theme, _keybindings, done) => {
		const items = tools.map((tool) => ({
			id: tool.name,
			label: tool.name,
			description: tool.description,
			currentValue: renderCurrentValue(tool.name, catalog),
			values: [renderDefaultValue(catalog.isDefaultEnabled(tool.name)), renderDisabledValue()],
		}));
		const list = new SettingsList(items, 10, getSettingsListTheme(), async (name, value) => {
			if (!catalog.get(name)) return;
			await catalog.setOverride(name, parseOverride(value));
			list.updateValue(name, renderCurrentValue(name, catalog));
		}, () => done(undefined), { enableSearch: true });
		return list;
	}, { overlay: true, overlayOptions: { anchor: "left-center", margin: { left: 1, right: 1 } } });
}

export default function registerToolManager(pi: ExtensionAPI, getToolCatalog: () => ToolCatalog): void {
	pi.registerCommand("tools", {
		description: "Show and override tool model-invocation settings",
		handler: async (_args, ctx) => showToolManager(ctx, getToolCatalog()),
	});
}
