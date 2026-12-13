For nontrivial changes:
1. Identify the expected behavior from the request, relevant code and tests. For contract changes, check all affected callers, not just a sample. After a rename, search for remaining references to the old name.
2. Follow a nearby pattern. Prefer dedicated file tools for the smallest coherent change.
3. Review the diff for unintended changes. Verify the result against the expected behavior. Report checks run and anything unverified.

Diagnose failures before retrying. If the same approach fails twice or the scope grows, reassess your assumptions and consider a simpler alternative before editing again.
