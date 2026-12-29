# playwright-dam

A digital asset management (DAM) app for storing, organising and finding files in the browser.

You can upload files and whole folders, describe and search them, and restore what you deleted. You can also attach text to a file or folder, such as rules for an AI agent that edits it, and use everything through an HTTP API.

It has two parts: a Java backend that stores the content, and a React page. The content store is built in, so there is no database to install.

> **It is made for one computer.** Everyone signs in, but there is no HTTPS, so do not open it to a network you do not trust.

## Documentation

| Page | What it covers |
| --- | --- |
| [Using the app](docs/using-the-app.md) | Files, folders, details, protection, search and the trash |
| [Accounts](docs/accounts.md) | Signing in, owners, general users and agents, and a forgotten password |
| [Permissions](docs/permissions.md) | Who may view, edit, protect and delete what |
| [Agents](docs/agents.md) | Giving a program a key, what it may do, and instructions for it |
| [Attachments](docs/attachments.md) | Text that belongs to a file or folder, such as rules for an agent |
| [API](docs/api.md) | Every request, with examples |
| [Storage and settings](docs/storage-and-settings.md) | Where content is kept, backups, disk clean-up and settings |
| [Development](docs/development.md) | Project layout, running the tests, and project records |
| [Testing strategy](docs/testing.md) | Which kind of test to write, and when to write a unit test |

## Set up

You need:

- **Java 21**, with `JAVA_HOME` set to its folder
- **Node.js 22.22.2 or later in version 22**, or 24.15 or later in version 24, with npm

You do not need Maven. The backend downloads it, and its libraries, the first time it starts.

Install the packages of the page once, from the project folder:

```sh
cd frontend
npm install
```

## Start the app

Use two terminals, each in the project folder.

**1. Start the backend**

On Windows, in PowerShell:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

On macOS or Linux, or in Git Bash:

```sh
cd backend
./mvnw spring-boot:run
```

It is ready when http://localhost:8080/api/status shows the name of the repository.

**2. Start the page**

```sh
cd frontend
npm run dev
```

**3. Open http://localhost:5173**

The first time, it asks you to create the first owner: see [Accounts](docs/accounts.md). After that, everyone signs in.

The top of the page says "Connected to Apache Jackrabbit Oak". If it says "Cannot reach the server", start the backend and reload the page.

To stop, press Ctrl+C in each terminal. Your files are kept in `backend/data/`. See [Storage and settings](docs/storage-and-settings.md) to back them up or keep them somewhere else.

After you update the code, restart the backend, and run `npm install` in `frontend` again.
