
import type { Skill } from "@earendil-works/pi-coding-agent";
import { readMarkdown } from "../../../lib/read-markdown.ts";



export interface SkillMetadata extends Record<string, unknown> {
	description?: string;
	"disable-model-invocation"?: boolean;
}

export async function loadSkillMetadata(skill: Skill): Promise<SkillMetadata> {
	const { metadata } = await readMarkdown<SkillMetadata>(skill.filePath);
	return metadata;
}

export async function loadSkillContent(skill: Skill): Promise<string> {
	const { content } = await readMarkdown(skill.filePath);
	return content;
}
