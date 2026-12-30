# Decisions

The newest are at the end. A later one replaces an earlier one that says something else.

## 2026-12-23
- Backend is Spring Boot with embedded Oak: easy to test, suits TDD.
  Rejected: Apache Sling (more to learn), AEM (needs a licence).
- Frontend is React: suits an interactive SPA.
- First version scope: see plans/001-first-version.md.
- Keep tools and caches on F:, not C: (user preference).
- Versions: Java 21, Spring Boot 4.2.1, Oak 2.8.0, React 19, Vite 8, Vitest 5, MSW 3.
- Playwright is pinned to 1.64.0 to reuse the browsers already installed; newer
  releases would download more to C:. To upgrade, set PLAYWRIGHT_BROWSERS_PATH on F:.
- Oak uses its in-memory store for now, so content is lost on restart.
  Pick a persistent store before real use.
- Folder creation is synchronized: Oak merges identical concurrent adds, so duplicates would report success. Revisit before running more than one server.
- Storage (replaces the in-memory note above): Oak Segment Tar node store plus a file data
  store for binaries, in `dam.repository.dir` (default backend/data/, not committed).
  Simplest persistent setup for one server, with no database to install. Tests use memory.
- Uploads are limited to 100 MB per file, enforced by the backend (413).
- Uploading never overwrites: a name already in use is a 409. Versioning is a later plan.
- A file's type is what the client sends and is not verified. Check it before serving files.
- Added oak-segment-tar, oak-blob-plugins, jackrabbit-data 2.22.5 and metrics-core 3.2.6
  (Oak needs the last two but does not bring them in).
- jsdom pinned to 30.1: Vitest 5.1.2 cannot read files under jsdom 31. Upgrade once it can.
- The one-server limit on duplicate checks now covers files and folders (DamContent.addChild).
- Asset lists use offset and limit (default 20, maximum 100) and return the total. Simple for
  page buttons; a change between two requests can shift items across pages.
- Listing reads all children of a folder to sort by name and count them, with no query or index.
  Revisit when folders hold thousands of files.
- Thumbnails (PNG, at most 480 px a side, 200 until 2026-12-29) are kept in /var/dam/thumbnails under the content node's
  identifier, with a status. nt:file and nt:resource allow no extra children or properties.
- One background thread makes them with Java's ImageIO, so no new dependency. Pending ones are
  picked up again at startup.
- Only PNG, JPEG, GIF and BMP get thumbnails, and images over 40 megapixels are not decoded.
  Only the generated PNG is served, never the uploaded file.
- The UI polls the list every second while a thumbnail is pending.
- Known limits: JPEG EXIF rotation is ignored, failed thumbnails are not retried, and files
  uploaded before slice 4 have none.
- Metadata is a custom mixin (dam:described, in dam.cnd) on the file node: title, description, tags.
  JCR's mix:title has no tags.
- PUT /api/assets/metadata replaces all three; a field left out is cleared. Concurrent edits are
  not detected, the last one wins.
- Limits: title 200, description 2000, 20 tags of 50 characters. Tags cannot contain commas, and
  duplicates differing only in case are dropped.
- Delete was permanent until plan 005 added the trash. The UI still asks first.
- A folder with contents is only deleted when the request says recursive=true (else 409), and the
  asset root never.
- Deleting does not reclaim disk space: binaries stay in the file data store until a garbage
  collection, which is not set up.
- Plan 003 (version 2 basics) is built one slice at a time.
- Downloads are sent as application/octet-stream attachments with nosniff. view=true shows a file
  in the browser only if its bytes are PNG, JPEG, GIF or BMP, whatever type was claimed. SVG is
  never shown, as it can carry scripts.
- Rename and move are one operation: POST /api/assets/move or /api/folders/move?path= with the
  destination folder and name. Moving something to where it already is does nothing.
- Thumbnails need no work on a move: they are stored under the content node's identifier, which
  stays the same.
- The destination folder is typed as a path. A folder picker was left out to keep the slice small.
- Search uses Oak's built-in node type index, which narrows the query to files. The text match then
  checks every file, so it slows as the store grows. A real full-text index needs oak-lucene, a new
  dependency. No index definition of our own was needed.
- Search matches part of a name, title or tag, not the description. % and _ are ordinary text.
- Search results reuse the file table, so details, move and delete work from them. A file edited so
  that it no longer matches leaves the results and its details close.
- Several files are uploaded one request at a time through the existing endpoint, so the backend
  did not change and one failure does not stop the rest. After a failure only the failed files
  stay chosen.
- Files can be dropped anywhere on the page and go into the open folder. On search results they
  are ignored, but the browser is still stopped from opening them.
- The upload report is kept with its folder, so it survives opening another folder or searching.
- The layout is one stylesheet of plain CSS. Colours follow the system's light or dark setting;
  there is no switch in the app.
- Folders sit beside files on a wide window and above them on a narrow one. Files stay a table,
  not a grid, so it keeps its column headings and the existing tests are unchanged. Long names wrap.
- The backend's not-found page is one static file that Spring Boot picks up by name. It links to
  the development address of the app, http://localhost:5173. API clients still get JSON errors.
- All assets lists the files of every folder, with a Folder column, as its name says. The API does
  this with recursive=true; without it, a listing is still of one folder. Uploads there still go
  into the top folder. It reads every file to sort and count them, so it slows as the store grows.
- A selection belongs to one open folder or search and is dropped on leaving it, so nothing out of
  sight is deleted by surprise. It is kept while paging, and the question before deleting names it.
- A selection is deleted one request at a time through the existing endpoints, folders first. A
  selected file inside a deleted folder went with it, so it is not asked for again.
- All e2e and API tests are to be written in TypeScript (rule in the tdd-cycle skill).
- API tests are in e2e/tests/api and use Playwright's request client, so they run against the real
  server. What HTTP cannot show stays in Java: that a deleted file's stored thumbnail is gone, that
  search uses an index, and restarts. The Java API tests
  were removed, so `mvnw test` alone no longer checks the API: run the Playwright tests too.
- Each main section has a small muted heading: Search, Location, Folders, Files or Search results. The table caption says the same words as its section, so it is kept for screen readers only.
- Deleting moves the item to /var/dam/trash, outside the asset tree, so lists and search need no
  change to leave it out. Each item has a node of its own, so equal names do not clash.
- A stored thumbnail stays with a file in the trash and goes when the file is deleted for good.
- Restoring creates any missing folders on the item's path, empty, so it takes one step. Nothing
  else that was in them is restored.
- A restored folder is merged into a folder that has taken its place, or a recreated folder would
  block the deleted one. A folder inside it whose name a file has stays in the trash, and the answer
  lists it.
- A file whose name is taken gets the first free number, as in logo(1).jpg, wherever it is uploaded,
  moved, renamed or restored to. Nothing is overwritten. Folders are not numbered: creating, renaming
  or moving one onto a taken name is still refused, as two like-named folders are rarely meant.
- In the trash, files and folders from the same place with the same name are numbered too, but only
  for show: they are restored under their own name. The same name from other places is not numbered.
- The trash is only emptied by hand, and its list is not paged. Files in it still use disk space.
- A file's details open in a panel on the right, not under the table. If folders, files and details
  do not all fit, the folders move above the files. On a narrow window the panel is below the files
  and is scrolled to. Clicking a row opens it; the checkbox still only selects for deleting.
- Playwright can run beside servers that are already up: E2E_PORT_OFFSET moves both of its ports.
- A dropped folder is read in the browser and sent through the existing endpoints: folders first,
  then files one by one. Uploads and drops share one queue, so a second drop waits for the first.
- A dropped folder that is already there is added to, and files in it whose name is taken are
  numbered. So dropping the same folder twice makes a second copy of each file.
- A dropped folder is reported in one line with its number of files. Only failures are named.
- Thumbs.db, desktop.ini, .DS_Store and ._ files are left out of a dropped folder without a message.
  Other hidden files, such as .env, are uploaded, as they may be wanted.
- While files are being uploaded the browser asks before leaving the page. It uses its own words.
- What is typed about a file is kept when the file is renamed and stays on the page. If its new name
  puts it on another page, the list says "Moved to" and its path, as it does for another folder.
- When a refresh fails, the files already shown stay, with a message, and so do open details. While
  a thumbnail is pending the page keeps trying.
- One Upload button opens the file picker, and what is picked is uploaded at once. The browser's own
  file box is hidden, as it does not say what it is for. Files picked during an upload wait their turn.
- "Try failed files again" is in the report of the folder, once nothing is being uploaded. Files from a
  dropped folder are not tried again, as they would lose their place in it.
- Closing the details of a file gives the focus back to its name in the list.
- Attachments are named texts under the file's own node (dam:attachments), not files beside it, so
  they go wherever it goes and never show up in lists. Limits: 20 for each file, 256 KB each.
- The type of an attachment comes from the ending of its name. HTML and anything unknown is sent as
  plain text. JSON has to be valid; Markdown and YAML are not checked.
- PUT creates or replaces an attachment, and the last save wins. The page sends If-None-Match: * for a
  new one, so that adding never replaces by accident. Deleting an attachment is for good.
- Added oak-lucene 2.8.0 for a full-text index of attachments. It holds its own copy of Lucene
  4.7.2, which is no longer maintained. Look at this again before the app is on a network.
- The index is updated as part of each save, not in the background, so a search is never behind.
  Measured: 30 to 45 ms a search from 250 to 1,000 attachments.
- The cost is disk space: each save of an attachment leaves 150 to 200 KB of old index files behind, about
  200 MB for 1,000 saves, until there is a disk clean-up (on the "Later" list of plan 003).
- Attachments are searched by words, whole or from their start, all in one attachment. Names, titles and
  tags are still matched anywhere in the text and without an index. Chinese and Japanese text has no
  spaces between words and may not be found.
- Node types for attachments are in a file of their own, registered at startup if they are missing,
  so that a store from before them is upgraded.
- PUT /api/assets/content replaces the bytes of a file. The old ones cannot be brought back, so the page
  asks first. A generic type from the client does not replace a known one.
- An asset has a modified time. The page puts it in the address of a picture, as the browser
  would otherwise keep showing the old one.
- There is no sign-in, so anyone who can reach the app can change the rules that agents follow.
- Space is given back at startup, before requests, at most once a day (StoreCleaner). Trying it while the
  app runs gave nothing back. A server that is never restarted keeps growing.
- Nodes are compacted first, as old revisions still refer to old binaries. If that fails, no binary is
  removed. A failure is logged and never stops the app from starting.
- Binaries are removed whatever their age, as nothing is being uploaded at startup. Do not call the
  cleaner on a store that is in use.
- The time of the last clean-up is in last-clean-up.txt beside the store. Delete it to clean at the next
  start. dam.cleanup.enabled=false turns cleaning off.
- This replaces the earlier notes that deleting, and saving attachments, never give space back.
- What is attached to a folder counts for every file in it, at any depth (user's choice). Nothing is copied,
  so a change counts everywhere at once, and moving a file changes what counts for it.
- The app cannot tell rules from other text, so all attachments count. When names are the same, all are
  returned, the closest to the file last. The reader decides which to follow.
- GET /api/assets/attachments/applying gives an agent everything for a file in one request. With
  text=true it has the text too.
- A search lists folders apart from files, all at once, and the total counts only files. It does not list the
  files that a folder attachment counts for. Folders are still not found by their own name.
- Merging a restored folder keeps the attachments of both, numbered when a name is taken, even if there
  are then more than 20.
- The page grows with the window: the root text size grows from 1280 to 2880 px, up to one and a half times, and
  nearly everything is in rem. The maximum is --page-width in index.css (120rem, so 2880 px). Text does not
  shrink on a small window; the columns go under each other instead.
- Protection blocks every change to a file, also to its contents and details (user's choice).
- Agents stay outside the app and get in through the API, each with its own key (plan 013).
- There can be several owners, and always at least one: the last cannot be removed or made a general user (user's choice).
- Protection is a mark on the node (dam:protected). It is checked inside DamContent.change, so nothing can be
  protected between the check and the save. New code that changes content must call DamContent.requireFree,
  or requireAllFree when a whole folder goes along.
- Refused with 423. protectedBy names the highest folder that protects something, as that has to be freed first.
- A restore that would put anything into a protected folder is refused as a whole.
- Unit tests (JUnit) are for logic with many cases and no storage: the permission rules and the wait after wrong
  passwords. That every request applies the rules is tested through the API, in TypeScript.
- Accounts are nodes in /var/dam/accounts. The account of a session is read again for every request, so
  removing it, or a new role or password, counts at once. A stamp that changes with the password ends old sessions.
- Everything under /api/ needs an account unless SecurityConfig names it, so a new request is closed by default.
- The page sends back Spring Security's token from the XSRF-TOKEN cookie. It is sent by call() in api.ts, which
  every request of the page has to use.
- Wrong passwords are counted for each name, in memory. The attempt is counted before the password is checked.
- Names, not accounts, are kept on files and in the trash, so that they stay when an account goes. An account cannot
  be renamed.
- When a session ends by itself the files stay on the page, hidden, so nothing typed is lost for the same person.
- An owner who forgot the password gets a random one at startup (DAM_RESET_OWNER), shown in the server log.
- The backend listens on 127.0.0.1 only. The page and the tests connect to that address and not to localhost: Node
  tries localhost as IPv6 and IPv4, and on a busy computer that sometimes failed with a 502.
- PermissionRules decides, and knows nothing of the store. Access reads the settings and asks it. DamContent.file
  and folder have to be told what they are for, so code that forgets the permission does not compile.
- Settings are on the node (dam:permissions), by account id, so they go with a move. Permissions set while an owner is
  a general user stay, and count again when they are one.
- 404 for what someone may not view, 403 for what they may view but not change. 403 comes before 423.
- "applying" gives everyone who may view a file all its rules, also from hidden folders.
- Everything in the trash keeps the inherited settings on its entry. A restore limits what comes back to those.
- A request without an account may do nothing in Access, even if SecurityConfig would ever let it through. The app
  itself, outside a request, may do everything.
- An agent is an account with the role agent and a random key instead of a password. Only a SHA-256 hash of the
  key is kept: it is too long to guess, so it does not need the slow hash of a password.
- If a request has a key, only the key counts, never a session. The CSRF check is left out for those requests, which
  is only safe because of that.
- Agents start with nothing, unlike general users. What an agent can never do is decided in PermissionRules, so a
  setting in the store cannot change it.
- An agent stays an agent, as a change of role would leave a person with a key or an agent with a password.
- The Vite proxy uses its connections again. Each test run used about 5,700 of the 16,384 ports that Windows has for
  outgoing connections, and holds them for minutes, so some requests timed out after a few runs in a row.

## 2026-12-29
Design of the new UI, not built yet. Mockup: https://claude.ai/artifact/HV4dhi46mky6JDgJtGd1jk (private to the user)
- Files open as a list. A grid of previews is one click away.
- Deleting still asks first.
- Colours still follow the system's light or dark setting, with no switch in the app.
- Dark is night purple with warm yellow for what is active, from the sample picture city-night.jpg: #1d1738 page,
  #2b2350 side, #51418c selected, #ffd98a accent. Light is lavender and gray with the same purples for text and
  buttons: #faf9fc page, #e9e7f0 side, #d6cfeb selected, #51418c accent, #2b2350 text.
- React Aria Components for the menu, tabs, dialogs and messages, in plain CSS. It also has a folder tree and drag
  and drop for later, and documentation that coding agents can read. Rejected: Radix (unsure how actively it is kept
  up), Base UI (no folder tree), Mantine (its own look), shadcn/ui (expects Tailwind). See plans/014-new-look.md.
- The account menu was the trial of React Aria: 30 lines, and tests find it by role and name. It took the script of
  the built page from 80.5 to 129.2 kB compressed. The page and the tests are on the same computer, so that is fine.
- The user agreed to go on with it.
- Only the file with the menu knows React Aria. Its classes and data attributes are styled in index.css.
- Buttons are quiet by default. The class main is for what to press first and danger for what deletes or takes away.
  Names in the lists look like text, but are still buttons.
- colours.spec.ts measures the contrast of all text on the page, in light and dark. Switched off buttons do not count.
- The folders, Trash and search stay in place during a search and in the trash, and lead out of them. Ticks, New folder and
  Upload are only there while a folder is shown, as they belong to it.
- Folder settings is a panel that opens under the path, not a dialog, so the files stay in view. It is closed for each
  folder that is opened, except from "From folders" and "Folders found", which are about its attachments.
- The form for a new folder stays open after creating one, as before, for making several.
- Protected is also said beside the path, as the reason why Upload and New folder are gone was otherwise hidden.
- Between 832 and 1200 px wide the folders are at the side until a file is opened, and then go above the files.
- The list and the grid show all of a picture, and never larger than it is, where the mockup cropped it: a cropped logo
  is hard to recognise. The user decided this. Each has the same room, so that all rows are equally high.
- The choice of list or grid is in the localStorage of the browser, not with the account, as it depends on the screen.
- A thumbnail says for which size it was made (maxSide). At the start of the app, those of another size are made again
  in the background, and the old one is shown until then. Failed ones are still not tried again.
- When the app stops, thumbnails that are waiting are left for the next start. Before, it waited ten seconds and
  then interrupted the one it was at, which could be in the middle of writing to the store.
- The details of a file are in tabs of React Aria. All three stay in the page and are hidden, so that what is typed stays.
  Another file starts at Info.
- Replace contents is above the tabs too, beside Rename or move and Delete, as all of them are for the whole file.
- Without anything to see or change under Access, that tab is not there. Protected is said under the name of the file, as
  the reason why the buttons are gone would otherwise be in another tab.
- FormDialog is the only dialog for forms. It stays open while it is sending, so that a failure is seen. It closes when
  the session ends, as it would cover the form to sign in. What was typed in it is then gone.
- While a dialog is open, files dropped on the page are not uploaded. Only the box for a file in the dialog takes one.
- Questions are a hook, useQuestion, that is used like window.confirm: ask, wait, go on. Nothing in the app uses the
  browser's own questions any more, but for leaving during an upload.
- Where a button does what Cancel sounds like, such as cancelling a key, the other one says what it keeps.
- The message with Undo is our own small component, as the toast of React Aria is still marked unstable. There is
  one at a time, for the last delete.
- It closes after 5 seconds or on a click anywhere (user's choice, where it had no time limit). The time stops while
  the mouse or the keyboard is on it, as some people need longer to reach Undo. When an undo did not go as asked, only
  a click closes it. What was deleted is still in the trash.
- If what had the focus is gone after a delete, the message gets it, so that Undo is one press of Tab away.
- Undo restores one item after another, as the page deletes them. What fails is named, and Undo then tries only that.
- Deleting answers 200 with the id in the trash, where it answered 204 with nothing.
- In the list of folders a line divides Select all from the folders, and each folder has an icon. The icon is hidden from
  screen readers, as the name says enough.

- The folders at the side are a tree from the top, where they were only those in the open folder. See plans/015-folder-tree.md.
- hasFolders on a folder says whether to draw an arrow. It asks for the same permissions as the list, so it never gives
  away a hidden folder. It looks through the children of each folder until it finds one, so a folder with thousands of
  files and no folders takes longest.
- Every part of the tree that is shown is loaded again when a folder is opened or something changes, with one request each.
- The tree is nested lists of buttons, not the Tree of React Aria. That one is a grid of rows, where a folder is no button.
- A ticked folder covers the folders in it, so only the top one is sent to be deleted. Select all now means every top
  folder, also when another folder is open. The question before deleting names them.
- Deleting the open folder, or one it is in, by its tick opens the folder above what was deleted.
- In the path, the folders on the way are buttons with an outline and the open folder is a title, as it leads nowhere.
  Pressing one gives the focus to the title, as the button itself is gone.
- The trash tests run after all the others, as they empty the trash, also of what another test is about to undo.
- The trash lists what is in a deleted folder one folder at a time, when asked, as a folder may hold thousands of files.
  Paths are where things were. A folder that is only on the way to something someone may view is left out here.
- The trash in the page does not say who deleted something, and its button says Delete (user's choices). The API still
  has deletedBy, and the question before deleting still says that it is forever.
- One file or folder can be restored out of a deleted folder. The folders on the way are made again, and restoring the
  rest later joins them. The deleted folder stays in the trash, even when nothing is left in it.
- On a narrow window the trash is a list of cards. It is the same table, with its headings repeated in each card.
- Files and folders are dragged with the drag and drop of the browser, and moved with the requests that the form uses, one
  by one. It does not work on most touch screens or with the keyboard. The form does.
- A move by dragging offers Undo in the same message as a delete, as it is easy to let go in the wrong place. Undo moves
  each one back, so it is refused where a move would be.
- Places that cannot take what is dragged do not light up. For a step in the path the page does not know what may be done
  there, so the server may still refuse, and the message says so.
