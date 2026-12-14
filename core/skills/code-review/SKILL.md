---
name: code-review
description: >-
  Get an independent review of a change for bugs, unmet requirements and
  violations of documented standards. For simplification, use review-simplify.
disable-model-invocation: true
---
# Code Review

## Prepare the review

Use the user's explicit target first. Otherwise try the current branch against
its merge base, tracked working-tree changes, then the most recent implementation
changes relevant to the request. Verify the scope with a diff summary before
sending the reviewer the same command without `--stat`:

- Branch: `git diff --stat <base>...HEAD`
- Working tree (staged and unstaged): `git diff --stat HEAD`

Stop on an invalid or empty explicit target. If no changes qualify, say so.

Copy the original request and any agreed requirement changes. If unavailable,
use the referenced spec or relevant commit messages. Label inferred intent and
state when no spec is available.

## Delegate once

Start exactly one independent subagent in a fresh context. Use the user's
requested reviewer model if specified; otherwise use the subagent default.
Allow 15 minutes. Pass only the scope, full diff command, requirements and
reviewer instructions below. Keep the implementation discussion private.

Return the reviewer's report. If dispatch fails or the review is incomplete,
report the limitation instead of substituting an inline review.

## Reviewer instructions

Work read-only and without further delegation. Read the diff once. Check each
changed behaviour against all three criteria:

- **Bugs:** Identify defects introduced by the change. Give a reachable trigger
  and the observable consequence. Flag misleading names only when they materially
  misrepresent behaviour.
- **Spec:** Identify missing, incorrect or unrequested behaviour. Cite the
  requirement or scope boundary. Treat inferred intent as a lead, not proof.
- **Standards:** Check applicable project instructions. Consult additional rules
  only for the affected paths or change type. Cite the file and rule for each
  violation. Skip checks enforced by tooling and subjective style preferences.

Try to disprove each finding. Check relevant callers, guards and tests for
counterexamples. Consult history only when a suspected regression or invariant
depends on an earlier decision. Drop pre-existing issues, unsupported claims
and duplicates.

Report findings by severity, most serious first. Use one entry per issue:

`[P1] Bugs | path:line — trigger, evidence and impact`

Use P0 for catastrophic, P1 for serious, P2 for meaningful and P3 only for
unambiguous low-impact issues. For missing code, cite the nearest relevant
location. State any coverage gaps, including missing requirements. If no
findings survive, say `No issues found` and list the criteria checked.
