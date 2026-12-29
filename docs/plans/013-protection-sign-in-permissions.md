# Plan 013: protection, sign-in and permissions

Status: approved 2026-12-28. For use on one computer. Agents stay outside the app and use the API.

New dependency: spring-boot-starter-security, at the version Spring Boot 4.2.1 brings (Spring
Security 7.2.1).

## Slices

28. Protect a file or folder.
    - A Protected switch in the details of a file and in the folder panel, and a sign in the lists.
    - A protected file can be seen, searched and downloaded. Its contents, name, place, details
      and attachments cannot change, and it cannot go to the trash, so it cannot be deleted for good.
    - Protecting a folder protects everything inside it, and nothing can be added to it, also not by a
      restore from the trash. A file protected this way says which folder it comes from, and is
      freed there.
    - A folder with something protected anywhere inside it cannot be renamed, moved or trashed.
    - All assets cannot be protected, as that would lock the whole app.
    - Refused with 423 and a detail that names what is protected.
    - The app has no copy. If it gets one, protected files are left out. Downloading stays possible.
29. Sign in, for people.
    - The first start asks for a name and password for the first owner. Until then nothing else works.
    - An owner adds and removes people, sets a new password for them, and can make someone an owner or a
      general user again. Everyone can change their own password.
    - There is always at least one owner. The last one cannot be removed or made a general user, also not
      by themselves: 409, and the page says to make someone else an owner first. This holds when two
      owners remove each other at the same moment.
    - Everything but /api/status and signing in needs an account: 401 without one.
    - The server only accepts connections from this computer, unless a setting says otherwise.
    - Several wrong passwords in a row mean a wait.
    - An owner who forgets the password sets a new one with a setting at startup.
    - Files show who uploaded them and who changed them last, and the trash who deleted an item. Each
      change is a line in the server log. For what is there already, this is unknown.
30. Permissions, on folders and single files, for each account.
    - View, Edit, Edit attachments, Protect, Delete for good. All but View need View.
    - Only owners set them, and an owner always has them all. General users start with all of them.
    - The setting closest to the file counts and replaces the ones above it. Settings move with their
      file or folder.
    - What someone may not view does not exist for them: 404, and not in lists, totals, search or the
      trash. Folders on the way to something they may view show only their name.
    - What they may view but not change is refused with 403, and the page does not offer it.
    - A move needs Edit in both places. Moving or trashing a folder needs Edit on everything in it.
    - An item in the trash keeps the settings that counted for it, and restoring it never lets more
      people see it than before.
    - Whoever may view a file gets everything from "applying", also what is attached to folders they
      may not view, as those rules count for the file.
31. Agents.
    - An owner adds an agent and gets a key, shown once. It is sent as "Authorization: Bearer".
    - A key can be replaced or cancelled, which works at once.
    - An agent starts with nothing. An owner gives it View, Edit or Edit attachments where it is needed.
    - An agent can never be an owner, protect, free, delete for good, or manage accounts and permissions.
    - The docs get a page on accounts, and keys in the API examples.

Each slice is built test first, backend then UI then one Playwright journey, and ends with a
checkpoint. The app works after each one.

## How
- Protection is a mark on the node, read from the node and the folders above it, inside
  DamContent.change, so that nothing slips in between the check and the save.
- DamContent.file and folder are how every request finds its node. They will need to be told what it
  is for (view, edit, ...), so that new code cannot leave out the check. A test also calls every
  request without an account and with one that has no permissions.
- Permissions are checked by the app and not by Oak's own access control, which has no "closest replaces
  the rest" for several rights at once, no protection, and would show errors of its own.
- Accounts are in the store, outside the assets. Passwords are hashed with bcrypt, and only a hash of a
  key is kept.
- People have a session cookie the page's scripts cannot read, with Spring Security's CSRF token. A restart
  signs everyone out.
- New node types are registered at startup if missing, as for attachments. UpgradeTest covers a store
  from before.

## What changes for existing tests
After slice 29 the Playwright tests sign in first, through a shared setup, and the Vitest handlers
answer who is signed in. What the tests expect stays the same.

## Limits
- All of this works through the app only. A program that can write to backend/data can go round it, so
  agents should run without access to that folder.
- Whoever can view a file can save it and upload it again.
- An attachment on an unprotected folder still counts for a protected file in it. Protect the folder to
  lock the rules too.
- Hidden files can be guessed at in one way: an upload with the same name gets a number.

## Not in this plan
Groups, a full history of changes, versions, edit conflicts, HTTPS, and an MCP server.

## Done when
All suites, build and lint pass, screenshots are checked, and a real agent key has been used to read a
file with its rules, save it, and be refused on a protected one.
