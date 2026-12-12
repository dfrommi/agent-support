# Agent Skills and Extensions

Skills and extensions for how I work with Pi.

## How I work

| Step | Skill/Tool | Purpose | Outcome | Example |
| --- | --- | --- | --- | --- |
| 1 | discuss | Get interviewed by the agent until a common understanding is reached | Requirements aligned | `/skill:discuss add a new API to expose sensor data. It will be used in Grafana dashboards.` |
| 2 | refine | Think about design and split into vertical slices | Implementation plan | `/skill:refine` |
| 3 | diff | Diff with comment possibility after each slice to provide review feedback. | Slice-implementation aligned | `/diff` |
| 4 | - | Approve slice to continue with next | Committed slice and start of next slice | `Approved` |
| 5 | review-simplify | Checks code for possible simplifications | Cleaner code | `/skill:review-simplify` |
| 6 | code-review | Full blown retro if the task is complex (optional as token-hungry) | Requirements and bugs checked | `/skill:code-review` |
| 7 | retro | Derive learnings for the future from the conversation | Skills and docs updated | `/skill:retro` |

Most tasks don't go the full distance. Very simple tasks or analysis uses none of it, smaller straight-forward tasks only `discuss` and maybe `review-simplify`.
For more complex tasks, a more capable model is used to `discuss` and `refine`. Implementation then switches to a smaller one.
If the conversation grows, skill `task-handoff` creates a handoff for a new conversation tailored to this process.

## Agent environment

The core extension selects a profile on each run: `autonomous` for
`gpt-6.3-astra`, `guided` for Luna and other or unknown models.

Any numbered section in `system-sections/` can have a profile variant.
For example, `profiles/02_role.guided.md` replaces `02_role.md` for guided
runs only. Keep the same number and section name. Without a shared file,
only profiles with a matching file get that section. Compare the two
`profiles/07_execution.*.md` files for an example.

`core/extensions/agent-context/prompt/system-prompt.ts` selects which visible
tools contribute guidelines to Pi's default `<rules>` section. Both profiles
share the same tool policy. Codey and user choices contribute their own
guidance. Short local hints cover edit scope, undo, batching and background
checks. Guided adds workflow and recovery steps, not more tool restrictions.
New tools keep their descriptions and schemas, but their rules are opt-in.
Inspect a callable tool's original guidance with
`return await api("tool_name")` in codemode. This affects prompt text only,
not tool access, edit safeguards or command blocking.

Use `job` for a long Bash check when there is independent work to do.
Start with `{ action: "start", command: "cargo test" }`, then
`{ action: "wait", id }` for the final status and output tail. `status`
does not wait; `cancel` stops a running command. Jobs run through Pi's
Bash hooks, not a second shell implementation. Timeout: 600 seconds by
default, up to 3600. At most three run at once; eight are retained, with
completed jobs evicted first. Reloading or leaving a session cancels its
jobs. A completion notification does not start a model turn.

See [Codey](codey/README.md) for programmatic code queries. Compare tool
use with `python3 scripts/analyze-sessions.py --model luna --only tools`.
Counts separate direct calls and nested calls, including those from
codemode. Pi records a background Bash call as unfinished if the start
tool returned before it finished. Collect the result with `wait`.

## Thirdparty Pi Packages

```bash
pi install npm:pi-context-view
pi install npm:pi-vimmode
pi install npm:@sherif-fanous/pi-catppuccin
pi install npm:pi-edit-guard
pi install npm:pi-env
pi install npm:pi-provider-litellm
```

## Thirdparty Skills

**Install:**

```
npx skills add mattpocock/skills -a pi -g --skill handoff --skill teach --skill writing-for-agents
gcx agent skills install create-dashboard debug-with-grafana investigate-alert manage-dashboards
```

**Update:**

```
npx skills update -g
gcx agent skills update
```
