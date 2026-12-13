import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function subagentResume(pi: ExtensionAPI) {
	pi.on("session_shutdown", (_event, ctx) => {
		if (process.env.PI_CODING_AGENT !== "true" || ctx.mode !== "print") return;

		const sessionId = ctx.sessionManager.getSessionId();
		if (!ctx.sessionManager.getSessionFile()) return;

		console.error(`<subagent>To resume this session: pi --session ${sessionId} -p "<prompt>"</subagent>`);
	});
}
