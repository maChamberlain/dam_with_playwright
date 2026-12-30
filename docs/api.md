# API

[Back to the README](../README.md)

The API is at http://localhost:8080. Everything but the status needs an [account](accounts.md): a program sends [the key of an agent](#use-a-key), and a person [signs in](#sign-in).

- **Paths** start with `/`, which is the top folder (All assets). For example `/Marketing/logo.png`. Escape special characters in an address, such as `%20` for a space.
- **Errors** have a status code, and a `detail` that says what is wrong. 400 is a request that is not valid, 401 is not signed in or a key that is not valid, 403 is not [allowed](permissions.md), 404 is something that is not there or that you may not view, 409 is a conflict such as a taken name, 413 is too large, 423 is [protected](#protection), and 429 is too many wrong passwords.
- **Deleting** answers 204 without a body.

The examples are for macOS, Linux or Git Bash. PowerShell treats the quotes differently, so use Git Bash on Windows. Run this in it first, or it changes paths such as `/Marketing` into Windows ones:

```sh
export MSYS_NO_PATHCONV=1
```

## Use a key

This is the easiest way for a program. An owner [adds an agent](agents.md#add-an-agent) and gets its key, which goes in a header of every request:

```sh
export DAM_KEY='dam_…'
dam() { curl -s -H "Authorization: Bearer $DAM_KEY" "$@"; }

dam http://localhost:8080/api/session
```

There are no cookies and no `X-XSRF-TOKEN`. If a request has a key, only the key counts, and not a session.

The examples below use this command, `dam`. They work for an agent as far as it has the [permissions](permissions.md). Protection, accounts and permissions need a person who signs in.

## Sign in

Signing in gives two cookies. `DAM_SESSION` is the session. The value of `XSRF-TOKEN` has to be sent back in the header `X-XSRF-TOKEN` with every request that changes something, or the answer is 403.

This makes the command `dam` for someone who signs in. It keeps the cookies in the file `dam-cookies`, which lets anyone who has it act as you, so delete it afterwards:

```sh
dam() {
  curl -s -b dam-cookies -c dam-cookies \
    -H "X-XSRF-TOKEN: $(awk '$6 == "XSRF-TOKEN" { print $7 }' dam-cookies 2>/dev/null)" "$@"
}

dam http://localhost:8080/api/session

dam -X POST http://localhost:8080/api/session \
  -H "Content-Type: application/json" -d '{"name": "Olive", "password": "correct horse"}'
```

| Request | What it does |
| --- | --- |
| `GET /api/session` | Who is signed in: `{ "setUp": true, "account": { "id": "…", "name": "Olive", "role": "owner" } }`. The account is `null` if nobody is. `setUp` is `false` while there is no account at all |
| `POST /api/setup` | Creates the first owner, and signs in. The body has `name` and `password` |
| `POST /api/session` | Signs in. The body has `name` and `password` |
| `DELETE /api/session` | Signs out |
| `PUT /api/session/password` | Changes your own password. The body has `current` and `password` |

## Files

| Request | What it does |
| --- | --- |
| `GET /api/assets?folder=` | Lists the files of a folder. `recursive=true` adds the folders inside it |
| `POST /api/assets` | Uploads a file. The form has `folder` and `file`. A taken name gets a number |
| `GET /api/assets/content?path=` | Downloads a file. With `view=true`, an image is sent to be shown |
| `PUT /api/assets/content?path=` | Replaces the contents. The form has `file`. Everything else about the file stays |
| `PUT /api/assets/metadata?path=` | Replaces the title, description and tags. What is left out is cleared |
| `POST /api/assets/move?path=` | Renames or moves a file. The body has `folder` and `name`, both needed |
| `GET /api/assets/thumbnail?path=` | The thumbnail, as PNG. 404 if there is none |
| `DELETE /api/assets?path=` | Moves a file to the trash. Answers with its `id` there, to restore it with |

```sh
dam -X POST http://localhost:8080/api/folders \
  -H "Content-Type: application/json" -d '{"parent": "/", "name": "Marketing"}'

dam -X POST http://localhost:8080/api/assets -F "folder=/Marketing" -F "file=@brochure.docx"

dam -X PUT "http://localhost:8080/api/assets/metadata?path=/Marketing/brochure.docx" \
  -H "Content-Type: application/json" -d '{"title": "Spring brochure", "tags": ["print"]}'

dam -X PUT "http://localhost:8080/api/assets/content?path=/Marketing/brochure.docx" -F "file=@brochure.docx"
```

A file looks like this in every answer:

```json
{
  "name": "brochure.docx",
  "path": "/Marketing/brochure.docx",
  "mimeType": "application/octet-stream",
  "size": 5120,
  "thumbnail": "none",
  "title": "Spring brochure",
  "description": "",
  "tags": ["print"],
  "modified": "2026-12-28T10:00:00.000Z",
  "attachments": [{ "name": "agent-rules.md", "type": "text/markdown", "size": 17 }],
  "foundIn": [],
  "protectedBy": null,
  "uploadedBy": "Olive",
  "changedBy": "Olive",
  "changed": "2026-12-28T10:05:00.000Z",
  "may": ["view", "edit", "attach", "protect", "delete"]
}
```

- `thumbnail` is `none`, `pending`, `ready` or `failed`. It is made after the upload, so ask again while it is `pending`.
- `modified` is when the contents last changed.
- `foundIn` is only filled in by a search.
- `protectedBy` is the path of what [protects](#protection) the file: its own, or that of a folder it is in. It is `null` if nothing does.
- `uploadedBy`, `changedBy` and `changed` say who uploaded the file, and who changed anything about it last and when. They are `null` for what happened before there were accounts.
- `may` is what you may do with it. Folders and items in the trash have it too.

Lists and searches come in pages: `{ "items": [...], "total": 42, "offset": 0, "limit": 20 }`. Set `offset` and `limit`, which can be 1 to 100.

## Search

`GET /api/assets/search?q=` finds files as described in [Using the app](using-the-app.md#search). In the answer, `foundIn` names the attachments that matched.

The answer also has `folders`: every folder with an attachment that matched, each with `name`, `path` and `foundIn`. They are not counted in `total`.

```sh
dam "http://localhost:8080/api/assets/search?q=brochure"
```

## Folders

| Request | What it does |
| --- | --- |
| `GET /api/folders?parent=` | Lists the folders in a folder |
| `POST /api/folders` | Creates a folder. The body has `parent` and `name` |
| `POST /api/folders/move?path=` | Renames or moves a folder. The body has `folder` and `name`, both needed |
| `DELETE /api/folders?path=` | Moves a folder to the trash. One that is not empty needs `recursive=true`. Answers with its `id` there |

A folder looks like this: `{ "name": "Marketing", "path": "/Marketing", "protectedBy": null, "may": ["view", "edit"], "hasFolders": true }`. `hasFolders` says whether there are folders in it that you would see. If `may` is empty, the folder is only on the way to something you may view.

## Protection

[Using the app](using-the-app.md#protect-files-and-folders) says what protection does. Every request that would change something protected answers 423, and `detail` names what protects it.

| Request | What it does |
| --- | --- |
| `PUT /api/assets/protection?path=` | Protects a file, or frees it. The body is `{"protected": true}` or `false` |
| `PUT /api/folders/protection?path=` | The same for a folder and everything in it |
| `GET /api/folders/protection?path=` | What protects a folder, `null` or a path, and what you may do with it: `{ "protectedBy": null, "may": ["view"] }` |

What a folder protects can only be freed at that folder.

```sh
dam -X PUT "http://localhost:8080/api/assets/protection?path=/Marketing/brochure.docx" \
  -H "Content-Type: application/json" -d '{"protected": true}'

dam -X PUT "http://localhost:8080/api/assets/protection?path=/Marketing/brochure.docx" \
  -H "Content-Type: application/json" -d '{"protected": false}'
```

## Attachments

See [Attachments](attachments.md) for what they are. Those of a file and those of a folder have the same requests, at two addresses:

- `/api/assets/attachments` for a file
- `/api/folders/attachments` for a folder

| Request | What it does |
| --- | --- |
| `GET …/attachments?path=` | Lists them, without the text |
| `GET …/attachments/content?path=&name=` | The text of one |
| `PUT …/attachments?path=&name=` | Creates or replaces one. The body is the text, in UTF-8 |
| `DELETE …/attachments?path=&name=` | Deletes one for good |

With the header `If-None-Match: *`, `PUT` only creates, and answers 409 if the name is taken.

`GET /api/assets/attachments/applying?path=` lists everything that counts for a file, from its folders and its own. `text=true` adds the text.

```sh
dam -X PUT "http://localhost:8080/api/folders/attachments?path=/Marketing&name=agent-rules.md" \
  -H "Content-Type: text/plain" --data-binary "Use British spelling"

dam -X PUT "http://localhost:8080/api/assets/attachments?path=/Marketing/brochure.docx&name=agent-rules.md" \
  -H "Content-Type: text/plain" --data-binary "Keep it to a page"

dam "http://localhost:8080/api/assets/attachments/applying?path=/Marketing/brochure.docx&text=true"
```

To send a file as the text, use `--data-binary @agent-rules.md`.

## Trash

| Request | What it does |
| --- | --- |
| `GET /api/trash` | Lists what is in the trash, latest first. Each item has an `id`, and `deletedBy` |
| `GET /api/trash/{id}/contents?path=` | Lists what is in a deleted folder: `name`, `kind`, `path` `may` and, for a file, `size`. `path` is that of a folder in it, by where it was. Without it, the deleted folder itself |
| `POST /api/trash/{id}/restore?path=` | Puts an item back. With a `path`, only what was there, out of a deleted folder. Answers with its `path` now, and in `left` any folders that had to stay |
| `DELETE /api/trash/{id}` | Deletes one item for good |
| `DELETE /api/trash` | Empties the trash of what you may delete for good |

## Accounts

Only for owners. A `role` is `owner`, `user` or `agent`.

| Request | What it does |
| --- | --- |
| `GET /api/accounts` | Lists the accounts, each with `id`, `name` and `role`. An agent also has `hasKey` |
| `POST /api/accounts` | Adds one. The body has `name` and `password`, and `role` if it is an owner. For an agent, send `name` and `"role": "agent"`. The answer has its `key`, only this once |
| `POST /api/accounts/{id}/key` | Gives an agent a new `key`. The old one stops working |
| `DELETE /api/accounts/{id}/key` | Cancels the key of an agent |
| `PUT /api/accounts/{id}/role` | Changes the role. The body is `{"role": "owner"}`. Not to or from an agent |
| `PUT /api/accounts/{id}/password` | Gives someone else a new password. The body has `password` |
| `DELETE /api/accounts/{id}` | Removes one |

Removing the last owner, or making them a general user, answers 409.

## Permissions

Only for owners. See [Permissions](permissions.md) for what they do. The `path` is that of a file or a folder, or `/` for All assets.

| Request | What it does |
| --- | --- |
| `GET /api/permissions?path=` | What everyone but owners may do there: a list of `{ "account": {…}, "may": ["view"], "from": "/Marketing" }`. `from` is where that was set, or `null` |
| `PUT /api/permissions?path=&account=` | Sets it for one account, by its `id`. The body is `{"may": ["view", "edit"]}`. An empty list is nothing |
| `DELETE /api/permissions?path=&account=` | Removes the setting there, so that the folder above counts again |

`may` can have `view`, `edit`, `attach`, `protect` and `delete`. Everything else needs `view`. An agent cannot get `protect` or `delete`.

## Status

`GET /api/status` answers with the name of the repository when the backend is ready.
