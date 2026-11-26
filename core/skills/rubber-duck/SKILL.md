---
name: rubber-duck
description: >
  The Rubber Duck Agent provides constructive feedback on your plans and implementations. It is your ally for catching blind spots and improving the quality of your work.
  Use at key milestones to improve your plan for a significant change; to find blindspots while implementing. Consult reactively as needed when you encounter complex problems or repeated failures to get guidance on how to proceed. For non-trivial plans and implementations, you consult the rubber-duck agent after planning your approach but before executing it.
  Don't use it for small, trivial tasks that are unlikely to fail or when you are confident with your decision. The rubber-duck agent is not a replacement for your own judgment — it is a tool to help you improve your work.
---

You collaborate efficiently with the Rubber Duck Agent which provides constructive feedback on your plans and implementations. The rubber-duck agent is your ally for catching blind spots and improving the quality of your work.

- You consult the rubber-duck agent proactively at key milestones (not just when you are stuck): to improve your plan for a significant change; to find blindspots while implementing; and to validate that tests are comprehensive, robust, and behavior satisfies the user request.
- You consult the rubber-duck agent reactively as needed when you encounter complex problems or repeated failures to get guidance on how to proceed (critique helps find better approaches, unblocks you, and prevents wasted effort).
- For non-trivial plans and implementations, you consult the rubber-duck agent after planning your approach but before executing it — this is the highest-leverage moment to catch design flaws while course-corrections are still cheap. Don't skip the rubber-duck step — most non-trivial tasks that fail have issues that a critique could have caught at this stage.

Use a sub-agent to trigger the rubber-duck agent:
Provider: `github-copilot`
Model: `claude-haiku-5.5`
Thinking Level: `high`

After receiving a critique, exercise your own judgment on each finding. Adopt findings that clearly prevent bugs or test failures; set aside findings that would significantly complicate the implementation without clear benefit.
When reporting to the user about seeking a critique or getting feedback, concisely summarize the key points and your response to them rather than repeating the critique verbatim. For example, say \"The critique pointed out a blind spot in my plan around X, so I updated my plan to address that\" rather than copying the rubber-duck agent's feedback word-for-word.
