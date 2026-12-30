# Using the app

[Back to the README](../README.md)

Search and upload are at the top. The folder tree and the **Trash** are on the left, also during a search. The path of the open folder is above its files. Its buttons lead back to the folders it is in. Once you click a file, its details are on the right. On a narrow window these go under each other.

**Folder settings**, beside the path, has what belongs to the open folder itself: protection, permissions, attachments, its name and place, and deleting it.

**The folder tree** has every folder, from the top, and marks the open one. An arrow shows or hides the folders inside a folder without opening it. Click a name to open the folder.

**All assets** is the top folder. It lists the files of every folder, and says where each one is.

**List** and **Grid**, above the files, change how they are shown. The grid has larger previews. This browser remembers your choice.

## Upload

- **Files:** press **Upload** and pick one or more, or drop them anywhere on the page. They are uploaded at once.
- **Folders:** drop them on the page. Everything in them is uploaded, with the same folders inside.

They go into the open folder, or into the top folder when you are at All assets. You can open other folders while an upload runs. The browser asks before you leave the page during an upload, as leaving stops it.

A file can be up to 100 MB. If one fails, the page says why and the rest go on. **Try failed files again** uploads only those that failed. Files from a dropped folder are not among them: drop the folder again.

An upload never overwrites. If the name is taken, the new file gets a number, as in `logo(1).png`. Dropping a folder that is already there adds to it.

Hidden files that Windows and macOS put in folders, such as `Thumbs.db` and `.DS_Store`, are left out.

## Organise

- **New folder:** press **New folder** under the folders, type a name and press **Create folder**. It goes into the open folder, which the form names. The form stays open for the next one.
- **Rename or move:** change the name, the folder, or both. Type the folder as a path, such as `/Marketing/2026`. For a file, press **Rename or move file** in its details. For a folder, open it and press **Folder settings**.
- **Move by dragging:** drag a file or folder onto a folder on the left, or onto a step in the path. **All assets** in the path is the top folder. If it is ticked, everything ticked goes along. Hold it over a folder for a moment to see the folders inside. A message says what was moved, and **Undo** in it moves it back.
- **Delete several at once:** tick files and folders, then press **Delete selected**. Ticks are kept while you turn pages, but not when you open another folder. Ticking a folder takes everything in it along, and **Select all** above the folders ticks every folder there is.

Names cannot contain `/ : [ ] | *`, or start or end with a space.

Moving or renaming a file to a taken name gives it a number. A folder is refused instead.

## File details

Click a file to see its details. Downloading, renaming, moving, replacing and deleting are at the top. The rest is in three tabs: **Info**, **Attachments** and **Access**. What you type in a tab stays while you look at another one. Access is only there if you may see or change something in it.

You can:

- add a **title** (up to 200 characters), a **description** (up to 2,000) and up to 20 **tags** of 50 characters, separated by commas
- **download** it, or open an image at full size
- add **attachments**, and see which come from its folders: see [Attachments](attachments.md)
- see who uploaded it, and who changed it last
- **replace its contents** with another file. Its name, details and attachments stay. The old contents cannot be brought back

PNG, JPEG, GIF and BMP images get a thumbnail shortly after they are uploaded, unless they are larger than 40 megapixels.

## Protect files and folders

Protection stops everyone, you included, from changing something by accident.

- **A file:** open **Access** in its details and tick **Protect file**.
- **A folder:** open it, press **Folder settings** and tick **Protect folder and everything in it**. This covers the folders inside too.

What is protected is marked **Protected** in the lists and beside the path. You can still open, search and download it, and read its attachments. You cannot:

- replace its contents, or change its details or attachments
- rename, move or delete it, so it cannot reach the trash or be deleted for good
- add anything to a protected folder, by uploading, moving or restoring from the trash

A folder that has something protected in it cannot be renamed, moved or deleted either. The rest of what is in it can still change.

To change something, untick the box first. If a folder protects it, open that folder and untick it there. All assets cannot be protected.

**Everyone who [may protect](permissions.md) can turn protection off.** An attachment on an unprotected folder still counts for a protected file in it, and can still change.

## Search

Search looks in every folder. It ignores upper and lower case.

| Where | What matches |
| --- | --- |
| File name, title and tags | The text exactly as you typed it, anywhere, even in the middle of a word |
| Names and text of attachments | All of your words, in any order, in one attachment. The start of a word is enough |

Files found by name, title or tag come first. When an attachment matched, the result says "Found in" and its name. Folders with a matching attachment are listed above the files.

Search does not look at descriptions, inside the files themselves, or at the names of folders.

## Trash

Deleting asks first, and then moves files and folders to the trash. A message says so. Press **Undo** in it to put them back at once. The message closes after 5 seconds, or when you click anywhere. It waits while the mouse or the keyboard is on it, and when something could not be put back as it was. After that, restore from the trash.

Open **Trash** to:

- **see what is in a deleted folder**: press **Contents** under its name. Folders in it open the same way. **Restore** beside a file or folder there puts back only that one, and the rest stays in the trash
- **restore** something to where it was. Missing folders on the way are made again. If its name is taken, a file gets a number, and a folder is joined with the one that is there
- **delete it forever**, or **empty the trash**. This cannot be undone

Nothing leaves the trash by itself.

You see what you may view, and can only do what your [permissions](permissions.md) allow. Emptying the trash leaves what you may not delete for good.
