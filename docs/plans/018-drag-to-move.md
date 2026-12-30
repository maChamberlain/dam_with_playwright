# Plan 018: drag files and folders to move them

Status: asked for by the user 2026-12-29. Slice 42 done 2026-12-29.

## Slice

42. Drag files and folders onto a folder to move them there.
    - From the list, the grid, search results and the tree, onto a folder in the tree or a step in the path. All
      assets, on the path, is the top folder.
    - Dragging something that is ticked takes everything that is ticked along.
    - A folder that is hovered over for a moment shows what is in it.
    - A folder that cannot take it does not light up: the one it is in, itself, one inside it, a protected one, or
      one that may not be changed. What is protected or may not be changed cannot be dragged.
    - A message says what was moved and where, and what failed, and offers Undo, which moves it back.
    - If the open folder is moved, it stays open in its new place.
    - The form to rename or move stays, for the keyboard and for touch screens.

## How
The drag and drop of the browser itself, through the requests there are. Nothing new on the server.

## Not in this plan
Dropping on folders in search results, or on the Trash button to delete. Copying.
