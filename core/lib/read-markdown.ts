import { readFile } from "node:fs/promises";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";

export interface ReadMarkdownResult<TMetadata extends Record<string, unknown> = Record<string, unknown>> {
	metadata: TMetadata;
	content: string;
}

export async function readMarkdown<TMetadata extends Record<string, unknown> = Record<string, unknown>>(
	filePath: string,
): Promise<ReadMarkdownResult<TMetadata>> {
	const source = await readFile(filePath, "utf8");
	const parsed = parseFrontmatter<TMetadata>(source);
	return { metadata: parsed.frontmatter, content: parsed.body };
}
