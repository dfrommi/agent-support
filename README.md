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
| 6 | code-review | One independent reviewer checks the change | Bugs, unmet requirements and standards violations identified | `/skill:code-review` |
| 7 | retro | Derive learnings for the future from the conversation | Skills and docs updated | `/skill:retro` |

Most tasks don't go the full distance. Very simple tasks or analysis uses none of it, smaller straight-forward tasks only `discuss` and maybe `review-simplify`.
For more complex tasks, a more capable model is used to `discuss` and `refine`. Implementation then switches to a smaller one.
If the conversation grows, skill `task-handoff` creates a handoff for a new conversation tailored to this process.

## Project instructions for `AGENTS.md`

Copy this block into the project's `AGENTS.md`. Adjust the glossary path if needed. If the project has no glossary, omit the second bullet.

```markdown
## Terminology and documentation

- Use established project terminology in code, tests and documentation.
- Read `GLOSSARY.md` before introducing or changing domain concepts.
- When changing public behavior or contracts, update affected documentation and examples in the same change.
```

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
