---
name: ui-testing
description: Use when writing React components or their tests in frontend/.
---
- Vitest with React Testing Library.
- Query by role and label; use test ids only when there is no accessible name.
- Test what the user sees and does, not component state.
- Mock HTTP at the network boundary (MSW), matching the backend's JSON contract.
- Cover loading, empty, error and processing states.
- In MSW handlers, read uploads with request.text(), as FolderBrowser.test.tsx does.
- Keep jsdom on 30.1 until Vitest can read files under jsdom 31.
- "Vitest failed to find the current suite" can mean the shell's path has f: in lower case. Run `cd /f/Documents/...` first.
- Uploads from jsdom arrive named "blob"; to tell files apart, make the content the name.
