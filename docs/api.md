# API

[Back to the README](../README.md)

The API is at http://localhost:8080. There is no sign-in, so requests need no key.

- **Paths** start with `/`, which is the top folder (All assets). For example `/Marketing/logo.png`. Escape special characters in an address, such as `%20` for a space.
- **Errors** have a status code, and a `detail` that says what is wrong. 400 is a request that is not valid, 404 is something that is not there, 409 is a conflict such as a taken name, 413 is too large, and 423 is [protected](#protection).
- **Deleting** answers 204 without a body.

The examples are for macOS, Linux or Git Bash. PowerShell treats the quotes differently, so use Git Bash on Windows. Run this in it first, or it changes paths such as `/Marketing` into Windows ones:

```sh
export MSYS_NO_PATHCONV=1
```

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
| `DELETE /api/assets?path=` | Moves a file to the trash |

```sh
curl -X POST http://localhost:8080/api/folders \
  -H "Content-Type: application/json" -d '{"parent": "/", "name": "Marketing"}'

curl -X POST http://localhost:8080/api/assets -F "folder=/Marketing" -F "file=@brochure.docx"

curl -X PUT "http://localhost:8080/api/assets/metadata?path=/Marketing/brochure.docx" \
  -H "Content-Type: application/json" -d '{"title": "Spring brochure", "tags": ["print"]}'

curl -X PUT "http://localhost:8080/api/assets/content?path=/Marketing/brochure.docx" -F "file=@brochure.docx"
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
  "protectedBy": null
}
```

- `thumbnail` is `none`, `pending`, `ready` or `failed`. It is made after the upload, so ask again while it is `pending`.
- `modified` is when the contents last changed.
- `foundIn` is only filled in by a search.
- `protectedBy` is the path of what [protects](#protection) the file: its own, or that of a folder it is in. It is `null` if nothing does.

Lists and searches come in pages: `{ "items": [...], "total": 42, "offset": 0, "limit": 20 }`. Set `offset` and `limit`, which can be 1 to 100.

## Search

`GET /api/assets/search?q=` finds files as described in [Using the app](using-the-app.md#search). In the answer, `foundIn` names the attachments that matched.

The answer also has `folders`: every folder with an attachment that matched, each with `name`, `path` and `foundIn`. They are not counted in `total`.

```sh
curl "http://localhost:8080/api/assets/search?q=brochure"
```

## Folders

| Request | What it does |
| --- | --- |
| `GET /api/folders?parent=` | Lists the folders in a folder |
| `POST /api/folders` | Creates a folder. The body has `parent` and `name` |
| `POST /api/folders/move?path=` | Renames or moves a folder. The body has `folder` and `name`, both needed |
| `DELETE /api/folders?path=` | Moves a folder to the trash. One that is not empty needs `recursive=true` |

A folder looks like this: `{ "name": "Marketing", "path": "/Marketing", "protectedBy": null }`.

## Protection

[Using the app](using-the-app.md#protect-files-and-folders) says what protection does. Every request that would change something protected answers 423, and `detail` names what protects it.

| Request | What it does |
| --- | --- |
| `PUT /api/assets/protection?path=` | Protects a file, or frees it. The body is `{"protected": true}` or `false` |
| `PUT /api/folders/protection?path=` | The same for a folder and everything in it |
| `GET /api/folders/protection?path=` | What protects a folder: `{ "protectedBy": null }`, or a path |

What a folder protects can only be freed at that folder.

```sh
curl -X PUT "http://localhost:8080/api/assets/protection?path=/Marketing/brochure.docx" \
  -H "Content-Type: application/json" -d '{"protected": true}'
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
curl -X PUT "http://localhost:8080/api/folders/attachments?path=/Marketing&name=agent-rules.md" \
  -H "Content-Type: text/plain" --data-binary "Use British spelling"

curl -X PUT "http://localhost:8080/api/assets/attachments?path=/Marketing/brochure.docx&name=agent-rules.md" \
  -H "Content-Type: text/plain" --data-binary "Keep it to a page"

curl "http://localhost:8080/api/assets/attachments/applying?path=/Marketing/brochure.docx&text=true"
```

To send a file as the text, use `--data-binary @agent-rules.md`.

## Trash

| Request | What it does |
| --- | --- |
| `GET /api/trash` | Lists what is in the trash, latest first. Each item has an `id` |
| `POST /api/trash/{id}/restore` | Puts an item back. Answers with its `path` now, and in `left` any folders that had to stay |
| `DELETE /api/trash/{id}` | Deletes one item for good |
| `DELETE /api/trash` | Empties the trash |

## Status

`GET /api/status` answers with the name of the repository when the backend is ready.
