import type { ExtensionContext, Skill, Theme } from "@earendil-works/pi-coding-agent";
import {
	Container,
	fuzzyFilter,
	getSelectPageIndex,
	Input,
	Key,
	matchesKey,
	Spacer,
	Text,
	type Focusable,
	type KeybindingsManager,
	type TUI,
} from "@earendil-works/pi-tui";
import { activatePendingSkill, deactivatePendingSkill, orderSkillsForPicker } from "./pending-skills.ts";

class SkillPickerComponent extends Container implements Focusable {
	readonly capturesViewportInput = true;
	private _focused = false;
	get focused(): boolean {
		return this._focused;
	}
	set focused(value: boolean) {
		this._focused = value;
		this.searchInput.focused = value;
	}
	private readonly searchInput = new Input();
	private readonly listContainer = new Container();
	private readonly footerText: Text;
	private filteredItems: Skill[] = [];
	private selectedIndex = 0;
	private readonly maxVisible = 10;
	private pending: string[];
	private readonly loaded: ReadonlySet<string>;
	private readonly skills: readonly Skill[];

	constructor(
		private readonly tui: TUI,
		private readonly theme: Theme,
		private readonly keybindings: KeybindingsManager,
		skills: readonly Skill[],
		pending: readonly string[],
		loaded: ReadonlySet<string>,
		private readonly onChange: (pending: string[]) => void,
		private readonly onClose: (pending: string[]) => void,
	) {
		super();
		this.skills = skills;
		this.pending = [...pending];
		this.loaded = loaded;

		this.addChild(new Text(this.theme.fg("accent", this.theme.bold("Load Skills")), 0, 0));
		this.addChild(new Spacer(1));
		this.addChild(this.searchInput);
		this.addChild(new Spacer(1));
		this.addChild(this.listContainer);
		this.addChild(new Spacer(1));
		this.footerText = new Text(this.getFooterText(), 0, 0);
		this.addChild(this.footerText);
		this.refresh();
	}

	private getFooterText(): string {
		const confirm = this.keybindings.getKeys("tui.select.confirm").join("/");
		const cancel = this.keybindings.getKeys("tui.select.cancel").join("/");
		const count = this.pending.length === 1 ? "1 skill pending" : `${this.pending.length} skills pending`;
		return this.theme.fg("dim", `  ${confirm} toggle · ${cancel} close · ${count}`);
	}

	private refresh(): void {
		const ordered = orderSkillsForPicker(this.skills, this.pending, this.loaded);
		const query = this.searchInput.getValue().trim();
		if (!query) {
			this.filteredItems = ordered;
		} else {
			const matches = fuzzyFilter(ordered, query, (skill) => `${skill.name} ${skill.description}`);
			const selected = new Set(this.pending);
			const selectedMatches = this.pending
				.map((name) => matches.find((skill) => skill.name === name))
				.filter((skill): skill is Skill => skill !== undefined);
			const rest = matches.filter((skill) => !selected.has(skill.name));
			this.filteredItems = [...selectedMatches, ...rest];
		}
		this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredItems.length - 1));
		this.updateList();
		this.footerText.setText(this.getFooterText());
	}

	private updateList(): void {
		this.listContainer.clear();
		if (this.filteredItems.length === 0) {
			this.listContainer.addChild(new Text(this.theme.fg("muted", "  No matching skills"), 0, 0));
			return;
		}

		const startIndex = Math.max(0, Math.min(this.selectedIndex - Math.floor(this.maxVisible / 2), this.filteredItems.length - this.maxVisible));
		const endIndex = Math.min(startIndex + this.maxVisible, this.filteredItems.length);
		for (let index = startIndex; index < endIndex; index++) {
			const skill = this.filteredItems[index];
			const selected = this.pending.includes(skill.name);
			const loaded = this.loaded.has(skill.name);
			const prefix = index === this.selectedIndex ? this.theme.fg("accent", "→ ") : "  ";
			const status = loaded
				? this.theme.fg("dim", "– ")
				: selected
					? this.theme.fg("accent", "✓ ")
					: "  ";
			const name = loaded
				? this.theme.strikethrough(skill.name)
				: index === this.selectedIndex
					? this.theme.fg("accent", skill.name)
					: skill.name;
			const state = loaded
				? this.theme.fg("dim", " (already loaded)")
					: selected
						? this.theme.fg("accent", " (pending)")
						: "";
			const description = skill.description ? this.theme.fg("muted", `  ${skill.description}`) : "";
			this.listContainer.addChild(new Text(`${prefix}${status}${name}${state}${description}`, 0, 0));
		}
		if (startIndex > 0 || endIndex < this.filteredItems.length) {
			this.listContainer.addChild(new Text(this.theme.fg("muted", `  (${this.selectedIndex + 1}/${this.filteredItems.length})`), 0, 0));
		}
	}

	handleInput(data: string): void {
		if (this.keybindings.matches(data, "tui.select.up")) {
			if (this.filteredItems.length > 0) {
				this.selectedIndex = this.selectedIndex === 0 ? this.filteredItems.length - 1 : this.selectedIndex - 1;
				this.updateList();
			}
			return;
		}
		if (this.keybindings.matches(data, "tui.select.down")) {
			if (this.filteredItems.length > 0) {
				this.selectedIndex = this.selectedIndex === this.filteredItems.length - 1 ? 0 : this.selectedIndex + 1;
				this.updateList();
			}
			return;
		}

		const pageIndex = getSelectPageIndex(this.keybindings, data, this.selectedIndex, this.filteredItems.length, this.maxVisible);
		if (pageIndex !== undefined) {
			this.selectedIndex = pageIndex;
			this.updateList();
			return;
		}

		if (this.keybindings.matches(data, "tui.select.confirm")) {
			const skill = this.filteredItems[this.selectedIndex];
			if (!skill || this.loaded.has(skill.name)) return;
			this.pending = this.pending.includes(skill.name)
				? deactivatePendingSkill(this.pending, skill.name)
				: activatePendingSkill(this.pending, skill.name);
			this.onChange([...this.pending]);
			this.refresh();
			return;
		}

		if (this.keybindings.matches(data, "tui.select.cancel") || matchesKey(data, Key.escape)) {
			this.onClose([...this.pending]);
			return;
		}

		if (matchesKey(data, Key.ctrl("c"))) {
			if (this.searchInput.getValue()) {
				this.searchInput.setValue("");
				this.refresh();
			} else {
				this.onClose([...this.pending]);
			}
			return;
		}

		const previousQuery = this.searchInput.getValue();
		this.searchInput.handleInput(data);
		const query = this.searchInput.getValue();
		if (query !== previousQuery) {
			if (query) this.selectedIndex = 0;
			this.refresh();
		}
		this.tui.requestRender();
	}

	getSearchInput(): Input {
		return this.searchInput;
	}
}

export async function showSkillPicker(
	ctx: ExtensionContext,
	catalogSkills: readonly Skill[],
	pending: readonly string[],
	loaded: ReadonlySet<string>,
	onChange: (pending: string[]) => void,
): Promise<string[] | undefined> {
	if (!ctx.hasUI) {
		ctx.ui.notify("Skill selection requires the interactive TUI.", "warning");
		return undefined;
	}

	return ctx.ui.custom<string[] | undefined>((tui, theme, keybindings, done) => {
		const component = new SkillPickerComponent(
			tui,
			theme,
			keybindings,
			catalogSkills,
			pending,
			loaded,
			onChange,
			(done),
		);
		component.focused = true;
		return component;
	}, {
		overlay: true,
		overlayOptions: { anchor: "bottom-left", width: "60%", margin: { left: 1, right: 1 } },
		blocked: { kind: "question", message: "Select skills" },
	});
}
