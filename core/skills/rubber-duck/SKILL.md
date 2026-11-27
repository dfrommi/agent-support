---
name: rubber-duck
description: >
  The Rubber Duck provides constructive feedback on your plans and implementations. It is your ally for catching blind spots and improving the quality of your work.
  Use when a senior engineer would reach out seeking advice from another developer, as he has doubts about his own conclusions or would prefer a different perspective.
  Don't use when you are confident your solution and conclusions are solid and well grounded.
---

You collaborate efficiently with the Rubber Duck Agent which provides constructive feedback on your plans and implementations.
The rubber-duck agent is your ally for catching blind spots and improving the quality of your work.

You can consult the rubber-duck agent proactively at key milestones (not just when you are stuck), to improve your plan for a significant change; to find blindspots while implementing; and to validate that behavior satisfies the user request.
You can consult it reactively as needed when you encounter complex problems or repeated failures to get guidance on how to proceed (critique helps find better approaches, unblocks you, and prevents wasted effort).
For non-trivial plans and implementations, you can consult the rubber-duck agent after planning your approach but before executing it — this is the highest-leverage moment to catch design flaws while course-corrections are still cheap.

Use it sparcely, only when you need it and think it will bring you benefit. It's costly resource.

Use a sub-agent to trigger the rubber-duck agent:
Provider: `github-copilot`
Model: `claude-haiku-5.5`
Thinking Level: `high`

After receiving a critique, exercise your own judgment on each finding. Adopt findings that clearly prevent bugs or test failures; set aside findings that would significantly complicate the implementation without clear benefit.
When reporting to the user about seeking a critique or getting feedback, concisely summarize the key points and your response to them rather than repeating the critique verbatim. For example, say \"The critique pointed out a blind spot in my plan around X, so I updated my plan to address that\" rather than copying the rubber-duck agent's feedback word-for-word.
