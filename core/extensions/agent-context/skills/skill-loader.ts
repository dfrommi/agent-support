import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Skill } from "@earendil-works/pi-coding-agent";
import { readMarkdown } from "../../../lib/read-markdown.ts";

const RESOURCE_DIRECTORIES = ["scripts", "references", "assets"] as const;

export interface SkillDocument {
	content: string;
	resourceFiles: string[];
}

export interface SkillMetadata extends Record<string, unknown> {
	description?: string;
	"disable-model-invocation"?: boolean;
}

export async function loadSkillMetadata(skill: Skill): Promise<SkillMetadata> {
	const { metadata } = await readMarkdown<SkillMetadata>(skill.filePath);
	return metadata;
}

async function listFiles(root: string): Promise<string[]> {
	const files: string[] = [];

	async function visit(current: string): Promise<void> {
		let entries;
		try {
			entries = await readdir(current, { withFileTypes: true });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
			throw error;
		}

		for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
			const filePath = path.join(current, entry.name);
			if (entry.isDirectory()) await visit(filePath);
			else if (entry.isFile()) files.push(path.resolve(filePath));
		}
	}

	await visit(root);
	return files;
}

async function findReferencedResources(baseDir: string, skillFilePath: string): Promise<string[]> {
	const candidates = (await listFiles(baseDir)).map((filePath) => ({ filePath, name: path.basename(filePath) }));
	const pending = [path.resolve(skillFilePath)];
	const visitedMarkdown = new Set<string>();
	const referenced = new Set<string>();

	while (pending.length > 0) {
		const markdownPath = pending.pop()!;
		if (visitedMarkdown.has(markdownPath)) continue;
		visitedMarkdown.add(markdownPath);

		let content: string;
		try {
			content = await readFile(markdownPath, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
			throw error;
		}

		for (const candidate of candidates) {
			if (!content.includes(candidate.name)) continue;
			referenced.add(candidate.filePath);
			if (candidate.filePath.toLowerCase().endsWith(".md") && !visitedMarkdown.has(candidate.filePath)) {
				pending.push(candidate.filePath);
			}
		}
	}

	return [...referenced]
		.filter((filePath) => {
			const relative = path.relative(baseDir, filePath).split(path.sep).join("/");
			return RESOURCE_DIRECTORIES.some((directory) => relative.startsWith(`${directory}/`));
		})
		.sort();
}

export async function loadSkillDocument(skill: Skill): Promise<SkillDocument> {
	const { content } = await readMarkdown(skill.filePath);
	return {
		content,
		resourceFiles: await findReferencedResources(skill.baseDir, skill.filePath),
	};
}
