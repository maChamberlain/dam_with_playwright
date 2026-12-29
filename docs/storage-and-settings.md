# Storage and settings

[Back to the README](../README.md)

## Where content is kept

Everything is in `backend/data/`, which Git ignores: files, folders, details, attachments, thumbnails and the trash. It is made the first time the backend starts.

Only one backend can use a content folder at a time. Do not change the files in it by hand.

## Back up and restore

1. Stop the backend.
2. Copy the whole `backend/data/` folder.

To go back, stop the backend and put the copy in its place. A copy made while the backend runs may not be complete.

## Disk clean-up

When you replace a file, delete it forever or save an attachment, the old data stays on the disk at first. The backend removes it when it starts, before the page can be used, and at most once a day. Nothing that is in use or in the trash is removed. The log says what was saved:

```text
Cleaned the store: 2407 KB became 1166 KB in 713 ms
```

- **To clean again on the same day,** stop the backend, delete `last-clean-up.txt` from the content folder and start again.
- **A backend that is never restarted is never cleaned.**
- If cleaning fails, the log says why and the backend starts anyway.

A store of many gigabytes may take longer to start on that day. This has not been measured.

## Settings

Set these as environment variables before you start the backend.

| Variable | Default | What it does |
| --- | --- | --- |
| `DAM_REPOSITORY_DIR` | `data` | The content folder. A relative path starts from `backend/` |
| `DAM_CLEANUP_ENABLED` | `true` | Set to `false` to turn off the disk clean-up |
| `DAM_RESET_OWNER` | | Gives an owner a new password at startup: see [Accounts](accounts.md#an-owner-forgot-the-password) |
| `SERVER_ADDRESS` | `127.0.0.1` | Which connections the backend accepts. The default is this computer only. There is no HTTPS, so think before changing it |
| `SERVER_PORT` | `8080` | The port of the backend |

And these before you start the page:

| Variable | Default | What it does |
| --- | --- | --- |
| `FRONTEND_PORT` | `5173` | The port of the page |
| `BACKEND_PORT` | `8080` | The port where the page looks for the backend. Change it together with `SERVER_PORT` |

For example, in PowerShell:

```powershell
$env:DAM_REPOSITORY_DIR = 'D:\dam-content'
.\mvnw.cmd spring-boot:run
```

On macOS or Linux, or in Git Bash:

```sh
DAM_REPOSITORY_DIR=/srv/dam-content ./mvnw spring-boot:run
```

The upload limit of 100 MB is in `backend/src/main/resources/application.properties`. Change both the file size and the request size there.
