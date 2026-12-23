---
name: ui-testing
description: Use when writing React components or their tests in frontend/.
---
- Vitest with React Testing Library.
- Query by role and label; use test ids only when there is no accessible name.
- Test what the user sees and does, not component state.
- Mock HTTP at the network boundary (MSW), matching the backend's JSON contract.
- Cover loading, empty, error and processing states.
