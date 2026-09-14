/**
 * Prevent macOS from sleeping while Pi is actively running an agent.
 *
 * Each Pi process owns its own caffeinate assertion. macOS combines these
 * assertions, so multiple Pi sessions work without shared state.
 */

import { spawn, type ChildProcess } from "node:child_process";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const MAX_RUNTIME_SECONDS = 2 * 60 * 60;
const CAFFEINATE_ARGS = [
	"-dims",
	"-t", String(MAX_RUNTIME_SECONDS),
	"-w", String(process.pid),
];

export default function (pi: ExtensionAPI) {
	if (process.platform !== "darwin") return;

	let caffeinate: ChildProcess | undefined;
	let stopping = false;

	function stopCaffeinate(): void {
		const child = caffeinate;
		if (!child) return;

		stopping = true;
		caffeinate = undefined;
		child.kill();
	}

	pi.on("agent_start", async (_event, ctx) => {
		// An agent run can only have one active assertion for this session.
		if (caffeinate) return;

		stopping = false;
		const child = spawn("caffeinate", CAFFEINATE_ARGS, {
			stdio: "ignore",
		});
		caffeinate = child;

		child.once("error", (error) => {
			if (caffeinate !== child) return;
			caffeinate = undefined;
			ctx.ui.notify(`Could not start caffeine: ${error.message}`, "error");
		});

		child.once("exit", (code, signal) => {
			if (caffeinate !== child) return;
			caffeinate = undefined;
			if (!stopping) {
				ctx.ui.notify(
					`Caffeine stopped unexpectedly${code === null ? ` (${signal ?? "unknown signal"})` : ` (exit ${code})`}.`,
					"warning",
				);
			}
		});
	});

	pi.on("agent_settled", async () => {
		stopCaffeinate();
	});

	pi.on("session_shutdown", async () => {
		stopCaffeinate();
	});
}
