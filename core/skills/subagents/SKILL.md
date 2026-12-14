---
name: subagents
description: Delegate work to Pi subagents or follow up with a previous subagent. Use only when the user explicitly requests delegation or a skill requires it. Discussing subagents or asking for a review alone does not authorize delegation.
---

# Subagents

Keep responsibility for the user's goal, decisions, integration and final answer.
Delegate only the authorized work. Authorization includes follow-ups on that work,
not additional independent reviewers or unrelated tasks.

## Brief each subagent

Write a self-contained brief. A new session cannot see the parent conversation.
Include the objective, relevant facts and source paths, constraints, permitted
changes and the result you need. Default to read-only work.

- For implementation, assign file ownership and specify the observable outcome.
  Ask for changes made, checks run and anything left unverified.
- For independent judgement, give the problem and evidence without your preferred
  conclusion or other reviewers' findings. Ask for supporting references and
  uncertainty. Introduce counterarguments on follow-up.

Tell each subagent: Work directly without further delegation unless explicitly
authorized. Resolve routine questions from local evidence. If blocked, return
the question, relevant evidence and a recommendation instead of prompting the user.

## Coordinate work

Run independent tasks in parallel when authorized. Separate sessions share the
working tree. Keep concurrent edits disjoint, including your own. Serialize
changes to shared files. Use separate worktrees for competing implementations.

## Start a session

Run Pi through Bash from the intended working directory. Let Pi create the ID.

```bash
pi -p --provider "$PI_PROVIDER" --model "$PI_MODEL" \
  --thinking "$PI_REASONING_LEVEL" 'Self-contained brief'
```

Use the user's selection first, then the invoking skill's selection, otherwise
inherit as shown. Keep provider and model compatible. For a requested alternative,
check `pi --list-models` if needed. If the requested model is unavailable, report
that instead of silently substituting another. A fresh opinion needs a new
session, not necessarily a different model.

For a long brief, use `mktemp`, write the brief as literal text and replace the
quoted prompt with `@"$file"`. Remove the file after Pi exits. Preserve Pi's exit
status through cleanup.

Check the exit status and retain both streams. Read the answer from stdout and
the `<subagent>` resume marker from stderr. Treat the marker as metadata. Record
the full session ID, purpose and working directory together. Preserve active
sessions in handoffs. If the marker is missing, do not guess the ID or use the
most recent session.

## Follow up

Resume from the recorded directory for clarification, missing evidence,
corrections, continued work or a user's follow-up. Send only the new information
and question. Keep the session's model and thinking settings unless asked to
change them.

```bash
pi --session "$session_id" -p 'Follow-up question'
```

Answer blockers from the parent conversation or local evidence first. Ask the
user only for decisions or information you cannot supply. Relay the answer to
the same session. If a run failed, inspect any partial changes before retrying.

## Integrate results

Check each result against its brief. Verify consequential claims against source
evidence. When agents disagree, test the disputed claim or send the strongest
counterargument back for examination. Decide by evidence, not votes.

Review the combined diff and run the required project checks after edits.
Synthesize the result for the user, including unresolved disagreements and
verification gaps. Return verbatim stdout only when requested.
