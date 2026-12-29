# Agents

[Back to the README](../README.md)

An agent is a program that works with your files, such as an AI assistant that edits text or pictures. It stays outside the app and uses the [API](api.md). Each agent has an account of its own, so you decide what it may do and can see what it did.

## Add an agent

1. As an owner, press your name at the top of the page and choose **Accounts**. Under **New account**, give it a name and choose the role **Agent**.
2. Copy the **key** that appears. It is shown only this once.
3. Open the folder or file it is for and press **Permissions**, for a folder under **Folder settings** and for a file under **Access**. Under the name of the agent, tick what it may do.

An agent may do nothing until you give it permissions, so step 3 is needed.

| Permission | When to give it |
| --- | --- |
| **View** | It has to find and read files, and the rules attached to them |
| **Edit** | It has to save its work. This also lets it upload, rename, move, and move to the trash |
| **Change attachments** | It has to write attachments. It can then also change its own rules |

An agent can never [protect](using-the-app.md#protect-files-and-folders) or free something, delete a file for good, or manage accounts and permissions.

**The app does not keep earlier contents of a file.** What an agent saves replaces what was there. Protect what must not change, or let the agent work on copies.

## How an agent works on a file

The agent sends its key with every request. It does not sign in. These examples are for macOS, Linux or Git Bash:

```sh
export MSYS_NO_PATHCONV=1
export DAM_KEY='dam_…'
dam() { curl -s -H "Authorization: Bearer $DAM_KEY" "$@"; }
```

**1. Find the file.** The search also looks in attachments:

```sh
dam "http://localhost:8080/api/assets/search?q=brochure"
```

**2. Read the rules** that count for it, from its folders and its own:

```sh
dam "http://localhost:8080/api/assets/attachments/applying?path=/Marketing/brochure.txt&text=true"
```

**3. Download it, edit it, and save it.** This keeps its details and attachments. Uploading it again would make a second file:

```sh
dam "http://localhost:8080/api/assets/content?path=/Marketing/brochure.txt" -o brochure.txt

dam -X PUT "http://localhost:8080/api/assets/content?path=/Marketing/brochure.txt" -F "file=@brochure.txt"
```

The details of the file now say that the agent changed it last. A page that was already open shows this after you reload it.

## Instructions for an AI agent

The app does not make an agent follow the rules, so tell it to. You can start from this text:

> You work with files in a DAM, through its HTTP API at http://localhost:8080. Send the header `Authorization: Bearer` followed by the key in the environment variable `DAM_KEY` with every request. Never print the key or write it to a file.
>
> Before you edit a file, request `/api/assets/attachments/applying?path=…&text=true` and follow everything in it. If two attachments conflict, follow the later one.
>
> Save your work with `PUT /api/assets/content?path=…`, as a form with the field `file`. Do not upload it as a new file.
>
> If the answer is 403, you are not allowed to do this. If it is 423, the file is protected. In both cases stop, and report the `detail` of the answer. Do not look for a way around it.

## Look after the key

Whoever has the key can do what the agent may do. Do not put it in a file in the app, in an attachment, or in code that you share.

Under **Accounts**:

- **New key** replaces the key, such as when it is lost or someone else saw it. The old one stops working at once.
- **Cancel key** stops the agent at once. Its permissions stay, for when you make a new key.
- **Remove** takes the agent away. What it uploaded stays.

The app keeps only a fingerprint of the key (a hash), so nobody can look it up later.

## What this does not protect against

An agent that runs on this computer as you may also be able to reach your files outside the app, such as the [content folder](storage-and-settings.md). The permissions only count for what it does through the API. To limit the rest, use the settings of the agent itself.
