import { randomUUID } from "node:crypto";
import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const MAX_RUNNING = 3;
const MAX_RETAINED = 8;
const MAX_CHARS = 6000;

type State = "running" | "succeeded" | "failed" | "cancelled";

interface Job {
	id: string;
	controller: AbortController;
	state: State;
	done: Promise<void>;
	output?: string;
	exitCode?: number;
}

function tail(text: string): string {
	return text.length > MAX_CHARS ? `[earlier output omitted]\n${text.slice(-MAX_CHARS)}` : text;
}

async function run(job: Job, ctx: ExtensionToolContext, command: string, timeout: number, signal: AbortSignal) {
	try {
		// Nested execution preserves Bash overrides, tool availability and tool_call guards.
		const { result, isError } = await ctx.executeTool("bash", { command, timeout }, { signal });
		job.state = isError ? "failed" : "succeeded";
		job.output = tail(result.content.filter(c => c.type === "text").map(c => c.text).join("\n"));
		const data = result.structuredContent;
		if (data && typeof data === "object" && "exit_code" in data && typeof data.exit_code === "number") {
			job.exitCode = data.exit_code;
		}
	} catch (error) {
		job.state = "failed";
		job.output = tail(String(error));
	}
	if (signal.aborted) job.state = "cancelled";
}

export default function registerJobs(pi: ExtensionAPI) {
	const jobs = new Map<string, Job>();

	pi.on("session_shutdown", async () => {
		const pending = [...jobs.values()].filter(job => job.state === "running");
		jobs.clear();
		for (const job of pending) job.controller.abort();
		await Promise.allSettled(pending.map(job => job.done));
	});

	pi.registerTool({
		name: "job",
		label: "Background job",
		description: "Use Bash for commands you will wait for. Use this tool only when you can do independent work while the command runs. Start a job, do that work, then wait to collect the final output tail. Use status to poll or cancel. Session only. Wait before claiming success.",
		reachesTools: () => ["bash"],
		parameters: Type.Object({
			action: Type.Union([Type.Literal("start"), Type.Literal("status"), Type.Literal("wait"), Type.Literal("cancel")]),
			command: Type.Optional(Type.String({ description: "Bash command for start only" })),
			timeout: Type.Optional(Type.Integer({ minimum: 1, maximum: 3600, description: "Seconds for start (default 600)" })),
			id: Type.Optional(Type.String({ description: "Job id for status, wait or cancel" })),
		}),
		outputSchema: Type.Object({
			id: Type.String(),
			state: Type.Union([Type.Literal("running"), Type.Literal("succeeded"), Type.Literal("failed"), Type.Literal("cancelled")]),
			exitCode: Type.Optional(Type.Integer()),
			output: Type.Optional(Type.String()),
		}),
		async execute(_callId, { action, command, timeout, id }, signal, _update, ctx) {
			signal?.throwIfAborted();
			let job: Job;
			if (action === "start") {
				if (!command?.trim() || id !== undefined) throw new Error("Provide a command and no id for start.");
				if (!ctx.tools.some(tool => tool.name === "bash")) throw new Error("Bash is not available.");
				const running = [...jobs.values()].filter(j => j.state === "running");
				if (running.length >= MAX_RUNNING) throw new Error("Three jobs already running. Wait for one first.");
				if (jobs.size >= MAX_RETAINED) {
					const oldest = [...jobs.values()].find(j => j.state !== "running")!;
					jobs.delete(oldest.id);
				}

				const controller = new AbortController();
				const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
				job = { id: randomUUID().slice(0, 8), state: "running", controller, done: Promise.resolve() };
				jobs.set(job.id, job);
				job.done = run(job, ctx, command, timeout ?? 600, combined).then(() => {
					if (jobs.has(job.id) && ctx.hasUI) {
						ctx.ui.notify(`Job ${job.id}: ${job.state}`, job.state === "failed" ? "warning" : "info");
					}
				});
			} else {
				if (!id || command !== undefined || timeout !== undefined) throw new Error("Provide only the job id with this action.");
				const found = jobs.get(id);
				if (!found) throw new Error(`Unknown or expired job: ${id}`);
				job = found;
				if (action === "cancel") job.controller.abort();
				if (action !== "status") {
					const abort = () => job.controller.abort();
					signal?.addEventListener("abort", abort, { once: true });
					try {
						await job.done;
					} finally {
						signal?.removeEventListener("abort", abort);
					}
				}
			}

			const output = action === "wait" ? job.output : undefined;
			const structuredContent = {
				id: job.id, state: job.state,
				...(job.exitCode !== undefined && { exitCode: job.exitCode }),
				...(output !== undefined && { output }),
			};
			const exit = job.exitCode === undefined ? "" : ` (exit ${job.exitCode})`;
			const text = `Job ${job.id}: ${job.state}${exit}${output ? "\n" + output : ""}`;
			return { content: [{ type: "text", text }], structuredContent, details: {}, isError: action === "wait" && job.state !== "succeeded" };
		},
	});
}
