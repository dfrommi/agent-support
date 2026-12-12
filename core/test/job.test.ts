import assert from "node:assert/strict";
import test from "node:test";
import { createBashTool, type ExtensionAPI, type ExtensionToolContext, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import register from "../extensions/job.ts";

type Execute = ExtensionToolContext["executeTool"];
type Outcome = Awaited<ReturnType<Execute>>;

function session(executeTool: Execute, enabled = true) {
	let tool!: ToolDefinition;
	let shutdown!: () => Promise<void>;
	register({
		registerTool(definition: ToolDefinition) { tool = definition; },
		on(name: string, handler: typeof shutdown) {
			if (name === "session_shutdown") shutdown = handler;
		},
	} as ExtensionAPI);

	const ctx = { executeTool, tools: enabled ? [{ name: "bash" }] : [] } as unknown as ExtensionToolContext;
	async function call(args: Record<string, unknown>, signal?: AbortSignal) {
		const result = await tool.execute("test", args, signal, undefined, ctx);
		const data = result.structuredContent as { id: string; state: string; output?: string; exitCode?: number };
		return { ...data, failed: result.isError };
	}
	return {
		start: (command: string, signal?: AbortSignal) => call({ action: "start", command }, signal),
		status: (id: string) => call({ action: "status", id }),
		wait: (id: string, signal?: AbortSignal) => call({ action: "wait", id }, signal),
		cancel: (id: string) => call({ action: "cancel", id }),
		shutdown,
	};
}

function outcome(text: string, isError = false): Outcome {
	return {
		toolCall: { type: "toolCall", name: "bash", id: "test/1", arguments: {} },
		isError,
		result: { content: [{ type: "text", text }], details: {} },
	};
}

test("start returns before Bash completes, status is quiet, wait returns a bounded result", async () => {
	const pending = Promise.withResolvers<Outcome>();
	const jobs = session(async (name, args) => {
		assert.equal(name, "bash");
		assert.deepEqual(args, { command: "cargo test", timeout: 600 });
		return pending.promise;
	});
	const { id } = await jobs.start("cargo test");
	assert.equal((await jobs.status(id)).state, "running");
	pending.resolve(outcome("x".repeat(12_000) + "done"));
	const result = await jobs.wait(id);
	assert.equal(result.state, "succeeded");
	assert.ok(result.output!.length < 6100);
	assert.ok(result.output!.endsWith("done"));
	assert.equal((await jobs.status(id)).output, undefined);
});

test("non-zero exit status survives a real Pi Bash call", async () => {
	const bash = createBashTool(process.cwd());
	const jobs = session(async (_name, args, options) => {
		const result = await bash.execute("test/1", args as { command: string }, options?.signal);
		return { ...outcome("", Boolean(result.isError)), result };
	});
	const { id } = await jobs.start("printf 'failed check'; exit 3");
	const result = await jobs.wait(id);
	assert.equal(result.exitCode, 3);
	assert.equal(result.failed, true);
	assert.equal(result.state, "failed");
	assert.match(result.output!, /failed check/);
});

test("Bash availability and policy failures are respected without a fallback shell", async () => {
	const blocked: Execute = async () => outcome("Blocked by policy", true);
	await assert.rejects(session(blocked, false).start("check"), /not available/);
	const jobs = session(blocked);
	const { id } = await jobs.start("check");
	assert.equal((await jobs.wait(id)).output, "Blocked by policy");
	assert.equal((await jobs.status(id)).state, "failed");
});

test("cancel, interrupted wait and shutdown release pending jobs", async () => {
	let cancelled = 0;
	const jobs = session((_name, _args, options) => new Promise(resolve => {
		options!.signal!.addEventListener("abort", () => {
			cancelled++;
			resolve(outcome("aborted", true));
		}, { once: true });
	}));
	const first = await jobs.start("check 1");
	const second = await jobs.start("check 2");
	const third = await jobs.start("check 3");
	await assert.rejects(jobs.start("check 4"), /already running/);
	assert.equal((await jobs.cancel(first.id)).state, "cancelled");
	const controller = new AbortController();
	const waiting = jobs.wait(second.id, controller.signal);
	controller.abort();
	assert.equal((await waiting).state, "cancelled");
	await jobs.shutdown();
	assert.equal(cancelled, 3);
	await assert.rejects(jobs.status(third.id), /expired/);
});
