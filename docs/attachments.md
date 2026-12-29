# Attachments

[Back to the README](../README.md)

An attachment is a piece of text that belongs to a file or a folder. For example, `agent-rules.md` can hold rules for an AI agent that edits the file, and `licence.json` can hold the terms of a picture.

Attachments are not files in the app. They are not listed among the files, but you can [search](using-the-app.md#search) their names and text.

## Add and change them

- **On a file:** click the file, open **Attachments** in its details and press **Add attachment**.
- **On a folder:** open the folder, press **Folder settings**, then **Folder attachments**. At All assets, this attaches to everything.

Type the text, or load it from a text file. Click an attachment to read, change or delete it.

- The end of the name gives the type: `.md` or `.markdown`, `.json`, `.yaml` or `.yml`. Anything else is plain text.
- JSON must be valid to be saved. Markdown and YAML are not checked.
- A file or folder can have up to 20, of 256 KB each.

Attachments go wherever their file or folder goes: through a rename, a move, the trash and a restore. **Deleting an attachment is permanent.** It does not go to the trash, and earlier versions are not kept.

## Folder attachments count for the files inside

What is attached to a folder also counts for every file in it, and in the folders inside it. The details of a file list these in the same tab, under **From folders**.

"Count" means that the app finds them for you. Nothing is copied to the file, so:

- a change to a folder's attachment counts for all its files at once
- moving a file to another folder changes what counts for it

## Use them with an agent

One request gives an agent everything that counts for a file, with the text. [Agents](agents.md) says how to add an agent, and makes the command `dam`, which sends its key:

```sh
dam "http://localhost:8080/api/assets/attachments/applying?path=/Marketing/brochure.docx&text=true"
```

```json
[
  { "from": "/Marketing", "kind": "folder", "name": "agent-rules.md", "type": "text/markdown", "size": 20, "text": "Use British spelling" },
  { "from": "/Marketing/brochure.docx", "kind": "file", "name": "agent-rules.md", "type": "text/markdown", "size": 17, "text": "Keep it to a page" }
]
```

The order is from All assets down to the file, so the closest is last. Attachments with the same name are all there. The app does not merge them or choose between them.

**The app does not make an agent follow them.** An agent that only downloads the file does not see them. Tell it what to do, for example:

> Before you edit a file, request everything that applies to it, with the text. Follow all of it. If two attachments conflict, follow the later one.

To save its work, an agent [replaces the contents](api.md#files) of the file, which keeps its details and attachments. Uploading it again would make a second file.

Everyone who may [change attachments](permissions.md) can change these rules, also an agent. An agent may only do so if you gave it that permission. To stop everyone, [protect](using-the-app.md#protect-files-and-folders) the file or folder.

An agent that may view a file gets everything that counts for it, also from folders it may not view.
