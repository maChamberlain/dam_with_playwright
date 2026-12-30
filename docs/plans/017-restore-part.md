# Plan 017: restore part of a deleted folder, and the trash on a narrow window

Status: asked for by the user 2026-12-29. Slices 40 and 41 done 2026-12-29.

## Slices

40. Restore one file or folder out of a deleted folder.
    - A Restore button beside each thing in Contents, for who may change it. The rest stays in the trash.
    - It follows the rules of any restore: missing folders are made again, a taken name gets a number, a folder
      joins one that is there, and nobody can do more with it than before.
    - Restoring the rest later joins what was put back earlier.
    - API: `POST /api/trash/{id}/restore?path=`, where path is where it was. What is in a deleted folder also
      says what you `may` do with it.
41. On a narrow window each item in the trash is a card, with its details under each other, so that no word on
    a button breaks.

## Not in this plan
Deleting one file for good out of a deleted folder.
