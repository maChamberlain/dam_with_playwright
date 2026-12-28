# playwright-dam

A digital asset management (DAM) app for storing, organising and finding files. Content is kept in an embedded JCR repository, so there is no database to install.

You can:

- upload files by picking or dropping them, and whole folders by dropping them (up to 100 MB a file)
- organise files in folders, and rename, move or delete files and folders
- restore deleted files and folders from the trash, or delete them forever
- edit file details such as title and tags
- search all folders by name, title or tag
- see image thumbnails, open images at full size and download files

There is no sign-in yet, so run it only on a machine or network you trust.

## Requirements

- Java 21 (with `JAVA_HOME` set)
- Node.js 22 (22.22.2 or later) with npm

Maven is not needed: the included wrapper downloads it.

## Run the app

Start the backend and the frontend in separate terminals, each from the project root.

**1. Backend**

macOS, Linux or Git Bash:

```sh
cd backend
./mvnw spring-boot:run
```

Windows PowerShell:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

The API runs at http://localhost:8080. To check that it is up, open http://localhost:8080/api/status.

**2. Frontend**

```sh
cd frontend
npm install
npm run dev
```

**3. Open the app at http://localhost:5173**

The frontend sends its `/api` requests to the backend on port 8080, so both must be running. Stop either one with Ctrl+C.

## Where content is stored

Uploaded files are saved in `backend/data/`, which Git ignores. To use another folder, set the `DAM_REPOSITORY_DIR` environment variable before starting the backend.

## Run the tests

| Tests | Folder | Command |
| --- | --- | --- |
| Backend | `backend/` | `./mvnw test` |
| Frontend | `frontend/` | `npm test` |
| End to end and API | `e2e/` | `npm test` |

Before the first end-to-end run, install the frontend packages as above, then run this in `e2e/`:

```sh
npm install
npx playwright install chromium
```

To run only the API tests, use `npx playwright test tests/api` in `e2e/`.

The end-to-end and API tests start both servers themselves, on ports 8080 and 5173. If you have your own running, stop them first or set the environment variable `E2E_PORT_OFFSET` to `10000` to use other ports. They use a separate content folder and do not touch your files.

## Project layout

- `backend/`: Java, Spring Boot and Apache Jackrabbit Oak
- `frontend/`: React, TypeScript and Vite
- `e2e/`: Playwright tests
- `docs/`: plans, decisions, project rules and current progress
- `scripts/`: helper scripts
