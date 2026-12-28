# Plan 005: a trash folder

Deleting moves a file or folder to the trash, from where it can be put back or deleted for good.
Built test first.

14. Trash in the API.
    - The two existing DELETE endpoints move to the trash. Their rules stay the same.
    - GET /api/trash lists what was deleted, latest first.
    - POST /api/trash/{id}/restore puts it back where it was. Folders on its path that are gone
      are created again, empty; nothing else is restored. A folder is merged into one that
      has taken its place, and a file whose name is taken gets a number.
    - A file whose name is taken is numbered everywhere: upload, move, rename, restore and trash.
    - DELETE /api/trash/{id} deletes one item for good, with its thumbnails. DELETE /api/trash
      empties the trash.
    - Trash is stored outside the asset tree, so lists and search never see it.
15. Trash in the UI.
    - A Trash button below the breadcrumb opens the list: Restore, Delete forever, Empty trash.
    - Questions before deleting say it goes to the trash. Only deleting for good says it cannot
      be undone.
    - One Playwright journey.

Left out: emptying the trash by age, restoring to another folder, paging the trash.

## Done when
Backend, UI and Playwright tests, build and lint pass.
