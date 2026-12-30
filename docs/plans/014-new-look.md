# Plan 014: a new look

Status: approved and done 2026-12-29.

The design and why: docs/decisions.md, 2026-12-29. Mockup, private to the user:
https://claude.ai/artifact/HV4dhi46mky6JDgJtGd1jk

New dependency: react-aria-components 1.23.0 (Adobe, Apache-2.0, works with React 19). Fixed at that
version. Nothing is installed until this plan is approved.

## Slices

32. Try React Aria on the account menu.
    - Accounts, My password and Sign out move into a menu behind one button with the person's name.
    - It works with the mouse and the keyboard. Escape closes it and gives the focus back.
    - Stop and check with the user before going on: is the code clear, are the tests easy to write, and
      how much larger is the built page?
33. Colours and basics, in CSS only.
    - Lavender and gray when the system is light, night purple and yellow when it is dark.
    - Main, quiet and delete buttons look different. New spacing, corners and focus outlines.
    - The page uses a font that is already on the computer, so nothing is loaded from elsewhere.
34. The frame of the page.
    - Folders and Trash at the side, search and Upload at the top, and the path above the files.
    - On a narrow window the side goes above the files, as now.
    - New folder opens a small form. What belongs to the open folder (protection, permissions,
      attachments, rename or move, delete) moves behind one Folder settings button.
    - Dropping files anywhere on the page still works.
35. The list, and a grid.
    - The list stays a real table, with small previews and the open file marked.
    - Grid shows larger previews. The page opens in the list, and remembers the choice in this browser.
    - Selecting, turning pages and "Found in" work the same in both.
    - Backend: thumbnails of up to 480 px a side, now 200. The ones there are made again.
36. File details in tabs: Info, Attachments and Access.
    - What was typed stays when someone looks at another tab.
    - Download, Move and Delete are above the tabs. Move and Replace open a dialog.
37. Dialogs and messages of the app itself.
    - Every question the browser asks now (delete, delete for good, empty the trash, replace, accounts)
      becomes a dialog of the page. It says the same, and starts on Cancel.
    - After moving something to the trash, a message says so and offers Undo, which restores it.
    - Backend: deleting a file or folder answers with the id of its item in the trash, which Undo needs. Now it
      answers with nothing.
    - Leaving during an upload still uses the browser's own question, as a page cannot replace that one.

Each slice is built test first and ends with a checkpoint. The app works after each one.

## How
- React Aria is only for what HTML does not do well: the menu, tabs, dialogs and messages. The table,
  checkboxes, boxes to type in and ordinary buttons stay HTML.
- One stylesheet of plain CSS, with the colours as variables, as now.
- Things keep their role and name where they can, for screen readers, tests and agents that use a browser.

## What changes for existing tests
- Slices 32, 34 and 36: tests open the menu, the folder settings or a tab first. What they expect stays.
- Slice 37: tests that answer the browser's question press a button in the dialog. A shared helper does it,
  and what the question says is still checked.
- layout.spec.ts gets the new places of the panels. It still tests 320 to 3840 px, light and dark.

## Not in this plan
A folder tree, dragging files into folders, a folder picker for moves, addresses for folders and files,
and a switch between light and dark in the app.

## Done when
All suites, build and lint pass. Screenshots are checked by eye in light and dark, narrow and wide. Text has
a contrast of at least 4.5 to 1. Every task can be done with the keyboard alone. docs/using-the-app.md
is up to date.
