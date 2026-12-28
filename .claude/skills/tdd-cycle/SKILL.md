---
name: tdd-cycle
description: Use when adding or changing any behaviour or fixing a bug in this project. Red, green, refactor loop.
---
1. Read docs/progress.md and pick the next behaviour. One only.
2. Write the smallest test for it. Record it under "Failing test" in progress.md.
3. Run it through scripts/run-quiet.sh. Confirm it fails for the expected reason, not a typo or setup error. Check that the tests really ran: backend test code that does not compile also stops the Playwright server.
4. Write the least code that passes. Run again.
5. Refactor with tests green, then run the module's whole suite.
6. Update progress.md and add one line to docs/log/actions.md.

Never weaken or delete a test to make it pass without asking.

All e2e and API tests should be written in TypeScript.
