import type { SessionEntry } from "@earendil-works/pi-coding-agent";

function getText(content: string | Array<{ type: string; text?: string }>): string {
	return typeof content === "string" ? content : content.flatMap((part) => (part.type === "text" ? [part.text ?? ""] : [])).join("\n");
}

function isDuplicate(content: string | Array<{ type: string; text?: string }>, name: string): boolean {
	return getText(content) === `Skill already loaded in this session: ${name}.`;
}

export function getLoadedSkillNames(branch: SessionEntry[]): Set<string> {
	const loadedSkills = new Set<string>();
	const toolCallNames = new Map<string, string>();

	for (const entry of branch) {
		if (entry.type === "custom_message" && entry.customType === "skill") {
			const details = entry.details as { name?: unknown } | undefined;
			if (typeof details?.name === "string" && !isDuplicate(entry.content, details.name)) loadedSkills.add(details.name);
			continue;
		}
		if (entry.type !== "message") continue;

		const message = entry.message;
		if (message.role === "assistant") {
			for (const part of message.content) {
				if (part.type !== "toolCall" || part.name !== "load_skill") continue;
				const name = part.arguments.name;
				if (typeof name === "string") toolCallNames.set(part.id, name);
			}
		} else if (message.role === "toolResult" && message.toolName === "load_skill" && !message.isError) {
			const details = message.details as { name?: unknown } | undefined;
			const name = typeof details?.name === "string" ? details.name : toolCallNames.get(message.toolCallId);
			if (name && !isDuplicate(message.content, name)) loadedSkills.add(name);
		}
	}

	return loadedSkills;
}
