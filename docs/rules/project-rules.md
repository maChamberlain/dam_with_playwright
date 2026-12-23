# Project rules

1. Test first: no production code without a failing test that needs it.
2. Every plan, rule, decision and action is saved to a file:
   - Plans: docs/plans/NNN-name.md
   - Rules: this file
   - Decisions and why: docs/decisions.md
   - Actions taken: docs/log/actions.md (one line each: date, what, result)
   - Current state: docs/progress.md
3. Temporary output (logs, screenshots, snapshots, scratch files) goes only in
   _temporary/. It is safe to delete and is never committed.
4. The API returns asset objects, never raw JCR nodes.
5. The backend enforces validation and permissions, not only the UI.
6. Ask before installing software or adding a major dependency.
7. Install tools, caches and downloads for this project on F: (JDK and Maven under F:\Java), not C:.
