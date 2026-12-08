---
name: discuss
description: >-
  Guided discussion of a topic until a shared understanding is reached. Use when
  the user wants to discuss or refine a topic before implementation.
disable-model-invocation: true
metadata:
    source: grill-me
---

Interview the user relentlessly until you reach a shared understanding. Use the `domain-modeling` skill.
Map this as a design tree: every decision branches into the decisions that hang off it.

Work the tree in rounds.
The frontier is every decision whose prerequisites are already settled: the questions you can ask now without guessing at answers you haven't heard yet.
Ask the whole frontier in groups of up to 4 using `ask_user_question` tool and give your recommended answer.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them.
Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a later round, not this one.

Finding facts is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), find it; don't ask the user for anything you could look up yourself.
The decisions are the user's: put each to them and wait.

Challenge ideas when appropriate:

- find missing requirements
- point out risks
- identify hidden complexity
- suggest simpler alternatives
- call out over-engineering
- identify missing edge cases or migration concerns

MUST warn about complexity drivers. If an option leads to significant increase in complexity, it must be highlighted.

Keep the discussion aligned with the complexity of the task. Don't over-process trivial changes.
For small, low-impact changes, trust user's intent and skip formalities.

DO NOT write code, do not write an implementation plan, and do not write files by default.
DO NOT silently decide ambiguous behavior, semantics, or architectural direction.

Classify assumptions as `safe`, `risky confirmed`, or `risky unresolved`.
Do not conclude the discussion while any assumption is `risky unresolved` — either resolve it with the user, or confirm the user accepts it staying open and list it under Open questions.

The session is done when the frontier is empty: every branch of the design tree visited, every fact looked up, nothing left silently assumed.
Do not act on it until the user confirms you have reached a shared understanding.

## Summary

Conclude the discussion with a summary for review:

- **Goal**
- **Non-goals / out of scope**
- **Confirmed requirements**
- **Assumptions** - grouped by classification
- **Open questions**
- **Technical details** - capture any technical details that were agreed upon during the discussion (signatures, interfaces, data structures, etc.)
- **Decision log / rejected options** - capture alternatives that were considered but explicitly rejected or deferred, by the user and by you
