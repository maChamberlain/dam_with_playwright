# Plan 007: upload a folder by dropping it

17. Drop folders on the page, alone or together with files.
    - The folder is created in the open folder with everything in it: subfolders, empty ones too,
      and files.
    - A folder that is already there is added to. Files whose name is taken are numbered, as always.
    - What cannot be created or uploaded is reported with its reason, and does not stop the rest.
    - Drops and uploads wait their turn in one queue, and the page says how far it is.
    - No backend change: folders and files are sent one by one to the existing endpoints.

Left out: picking a folder with a button, cancelling, and trying failed files again after a drop.

## Done when
UI and Playwright tests, build and lint pass.

## Added after
18. Hidden system files in a dropped folder are left out, and the browser asks before leaving the
    page while files are being uploaded.
