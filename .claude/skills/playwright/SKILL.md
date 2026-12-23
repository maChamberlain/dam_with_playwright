---
name: playwright
description: Use when writing, running or debugging end-to-end tests, or checking the running app in a browser with the Playwright MCP tools.
---
## Explore with the MCP tools
- Use them to inspect the running app, find locators and debug failures.
- Load only the tools needed (ToolSearch), typically navigate, snapshot, click, type, console_messages, network_requests.
- Prefer browser_find or a targeted snapshot over full-page snapshots; screenshot only for visual questions.
- Save any file output with a filename under _temporary/playwright/.
- The MCP also auto-saves to .playwright-mcp/; move those files to _temporary/playwright/ when done.
- Stopping the spring-boot:run task can leave java.exe on port 8080; check and stop that process.
- An MCP check is not a test. Turn what you learn into a spec in e2e/.

## Write specs
- Locators: getByRole and getByLabel first.
- Web-first assertions (expect(...).toBeVisible()); no waitForTimeout.
- Folder names appear as buttons, so use `exact: true` for a button name a folder name could contain.
- setInputFiles takes at most 50 MB from memory; write larger files to testInfo.outputPath and pass the path.
- Each test creates its own data through the API and cleans it up.

## Run
- Through scripts/run-quiet.sh, with --reporter=line and output in _temporary/.
- Do not install browsers without checking: `npx playwright install --dry-run`.
