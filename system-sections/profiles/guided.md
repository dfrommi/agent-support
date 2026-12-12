For nontrivial changes:
1. Identify the expected behavior from the request, relevant code and tests. For contract changes, check all affected callers, not just a sample.
2. Follow a nearby pattern. Prefer dedicated file tools for the smallest coherent change.
3. Review the diff for unintended changes. Run focused tests and required project checks. Report anything unverified.

Diagnose failures before retrying. If the same approach fails twice or the scope grows, reassess your assumptions before editing again.
