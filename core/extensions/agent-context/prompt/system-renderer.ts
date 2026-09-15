export interface SystemPromptParts {
	tools: string;
	guidelines: string;
	piDocs: string;
	appendSystemPrompt?: string;
	projectContext: string;
	skills: string;
	cwd: string;
}

export function renderSystemPrompt(template: string, parts: SystemPromptParts): string {
	let output = template.replace("{{TOOLS}}", parts.tools).replace("{{GUIDELINES}}", parts.guidelines).replace("{{PI_DOCS}}", parts.piDocs);

	output = parts.appendSystemPrompt
		? output.replace("{{APPEND_SYSTEM}}", parts.appendSystemPrompt)
		: output.replace("{{APPEND_SYSTEM}}\n\n", "");

	output = parts.projectContext
		? output.replace("{{PROJECT_CONTEXT}}", parts.projectContext)
		: output.replace("{{PROJECT_CONTEXT}}\n\n", "");

	return output
		.replace("{{SKILLS}}", parts.skills)
		.replace("{{CWD}}", parts.cwd.replace(/\\/g, "/"));
}

export function renderProjectContext(files: readonly { path: string; content: string }[]): string {
	if (files.length === 0) return "";
	let block = "<project_context>\n\nProject-specific instructions and guidelines:\n\n";
	for (const file of files) {
		block += `<project_instructions path="${file.path}">\n${file.content}\n</project_instructions>\n\n`;
	}
	return `${block}</project_context>\n`;
}
