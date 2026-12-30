# Plan 015: a folder tree

Status: asked for by the user 2026-12-29. Slice 38 done 2026-12-29.

## Slice

38. The folders at the side are a tree.
    - It always starts at the top folders. The open folder is marked in it.
    - An arrow shows or hides the folders inside a folder, without opening it. Only a folder with folders
      in it, that this person may see, has an arrow.
    - Opening a folder also shows what is in it, and the way to it, also from the path or a search result.
    - What is shown stays shown while the page is open.
    - Ticking a folder means everything in it, so the folders in it are ticked too and cannot be unticked
      apart. A folder is half ticked when only something in it is ticked. Select all ticks every top folder.
    - If the open folder is deleted by its tick, the folder it was in opens.
    - New folder still goes into the open folder, and its form says which one that is.

## How
- The API gets one more field on a folder: hasFolders. It never gives away a hidden folder.
- Each part of the tree loads when it is shown, with the request there is.
- On a wide window the tree scrolls by itself, so that New folder and Trash stay in view and a long tree does not
  push the details of a file away. On a narrow one it takes at most half the height.
- Nested lists with a button for each arrow, not the Tree of React Aria: that is a grid of rows, where a
  folder is no longer a button, and every part of it is reached with Tab as it is.

## Not in this plan
Dragging files and folders onto the tree.

## Done when
All suites, build and lint pass. Screenshots are checked in light and dark, narrow and wide.
