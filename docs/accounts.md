# Accounts

[Back to the README](../README.md)

Everyone needs an account to use the app, and so does every [agent](agents.md).

## The first owner

The first time you open the app, it asks for a name and password for the first **owner**. Do this right after you start it: until then, any program on the computer could do it.

This also happens once after an update from a version without accounts. Your files stay as they are.

## Three kinds of accounts

| | Owner | General user | Agent |
| --- | --- | --- | --- |
| Files, folders, attachments, protection and the trash | Everything, always | Everything, unless an owner [limits it](permissions.md) | Nothing, until an owner allows it. Never protection or deleting for good |
| Accounts and permissions | Manages them | Only their own password | Nothing |
| Gets in with | A password | A password | A key, only through the API |

All owners have the same rights, so an owner can also remove another one.

**There is always at least one owner.** The last one cannot be removed or made a general user. Make someone else an owner first.

## Manage accounts

As an owner, press your name at the top of the page and choose **Accounts**. There you can add someone, make a person an owner or a general user, give them a new password, or remove them. All of this counts at once: someone whose account is removed, or who gets a new password, is signed out.

What someone uploaded stays when their account goes, with their name on it.

- Names have up to 50 characters. Upper and lower case do not matter when signing in.
- Passwords need at least 8 characters.

An agent stays an agent. See [Agents](agents.md) for its key.

## Your own password and session

- **My password** changes your password. It signs you out everywhere else.
- You are signed out after 12 hours without using the app, and when the backend restarts.
- After five wrong passwords in a row for a name, there is a wait of one minute.

## An owner forgot the password

Another owner can set a new one. If there is none, stop the backend and start it once with the name of the owner:

```powershell
$env:DAM_RESET_OWNER = 'Olive'
.\mvnw.cmd spring-boot:run
```

```sh
DAM_RESET_OWNER=Olive ./mvnw spring-boot:run
```

The new password is in the output of the backend. Sign in with it and change it. Before the next start, remove the setting, or the password changes again. In PowerShell: `Remove-Item Env:DAM_RESET_OWNER`.

If no owner has that name, the output lists the names of the owners.

## Who did what

The details of a file say who uploaded it, and who changed it last and when. The API says who deleted something in the trash, and the page does not. For anything from before there were accounts, this is not known.

The backend also writes a line in its output for every change, such as `Olive moved to the trash /Marketing/old.png`. The app does not keep these.

## What accounts do not protect against

- A program that can read or write the [content folder](storage-and-settings.md) can go round the app.
- There is no HTTPS, so passwords could be read on a network. The backend only accepts connections from its own computer, unless you change `SERVER_ADDRESS`.
