# Permissions

[Back to the README](../README.md)

Owners say what everyone else may do, on folders and on single files.

| Permission | Allows |
| --- | --- |
| **View** | See, search and download, and read attachments. Everything else needs this |
| **Edit** | Upload, create folders, change details, replace, rename, move, move to the trash and restore |
| **Change attachments** | Add, change and delete attachments, such as rules for an agent |
| **Protect** | Turn [protection](using-the-app.md#protect-files-and-folders) on and off |
| **Delete for good** | Delete from the trash |

Owners may always do everything. General users may do everything until an owner limits them.

[Agents](agents.md) are the other way round: they may do nothing until an owner allows it, and can never protect or delete for good.

## Set them

Open a folder and press **Folder settings**, or click a file and open **Access**. Then press **Permissions**. Tick what each person may do. It counts at once. To limit someone everywhere, do it at All assets.

**The setting closest to a file counts, and replaces the ones above it.** For example:

| Set for Dana on | Dana may |
| --- | --- |
| All assets | View |
| `/Marketing` | View and edit |
| `/Marketing/contract.pdf` | nothing |

Dana can view everything, edit in `/Marketing`, and does not know that there is a `contract.pdf`.

**Remove setting** leaves it to the folder above again.

## What someone may not view

It is not there for them: not in lists, totals, search or the trash, and its address answers that it cannot be found.

- If something inside a hidden folder is opened up for them, they see the names of the folders on the way, and nothing else in those.
- Rules still reach them. Whoever may view a file gets all [attachments that count for it](attachments.md#folder-attachments-count-for-the-files-inside), also from folders they may not view.
- A name can still give something away. An upload with the name of a hidden file gets a number, and a folder with the name of a hidden one is refused.

## Moving, deleting and restoring

- A move needs edit in both places. Afterwards the settings of the new place count, so someone may be able to do more with a file by moving it to where they may do more.
- Settings on a file or folder itself go with it.
- To move or delete a folder, someone needs edit on everything in it.
- What is in the trash keeps the settings that counted for it. Restoring it never lets anyone do more with it than before. If a folder is joined with a newer one of the same name, that one becomes as strict as the restored one was.

## Permissions and protection

They are separate. Permissions say who may do something. Protection stops everyone, owners too, until it is turned off. Owners can change permissions on something protected.
