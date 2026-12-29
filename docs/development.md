# Development

[Back to the README](../README.md)

## Project layout

| Folder | What is in it |
| --- | --- |
| `backend/` | Java and Spring Boot. Content is in an embedded Apache Jackrabbit Oak repository |
| `frontend/` | The page: React, TypeScript and Vite |
| `e2e/` | Playwright tests of the page, and in `tests/api/` of the API |
| `docs/` | This documentation and the project records |
| `scripts/` | Helper scripts |
| `_temporary/` | Logs and screenshots of test runs. Safe to empty, and not in Git |

The page sends its `/api` requests through the Vite development server to the backend. There is no packaged version for production yet.

## Run the tests

Set up the app first, as in the [README](../README.md#set-up).

| Tests | Folder | Command |
| --- | --- | --- |
| Backend | `backend/` | `./mvnw test`, or `.\mvnw.cmd test` in PowerShell |
| Page | `frontend/` | `npm test` |
| Page: types and build | `frontend/` | `npm run build` |
| Page: lint | `frontend/` | `npm run lint` |
| End to end and API | `e2e/` | `npm test` |
| API only | `e2e/` | `npx playwright test tests/api` |

Each run of the Playwright tests creates an owner first (`e2e/tests/owner.setup.ts`), and every test is signed in as that owner. Import `test` from `e2e/tests/test.ts`, not from Playwright.

The API is tested by the Playwright tests, so the backend tests alone do not cover it. The [testing strategy](testing.md) says which kind of test to write.

Before the first end-to-end run, install Playwright and its browser in `e2e/`:

```sh
npm install
npx playwright install chromium
```

The end-to-end tests start their own backend and page on ports 8080 and 5173, with an empty content folder, so your files are not touched. If your own are running, use other ports:

```powershell
$env:E2E_PORT_OFFSET = '10000'
npm test
```

```sh
E2E_PORT_OFFSET=10000 npm test
```

`scripts/run-quiet.sh` runs a command, keeps the full output in `_temporary/logs/` and shows only what failed. From `frontend/`, for example:

```sh
bash ../scripts/run-quiet.sh frontend npm test
```

## Project records

- [Project rules](rules/project-rules.md): how work is done here. Tests come first
- [Progress](progress.md): what is done and what is next
- [Decisions](decisions.md): what was decided and why
- [Plans](plans/): one for each piece of work, in order
- [Action log](log/actions.md): what was done and when
