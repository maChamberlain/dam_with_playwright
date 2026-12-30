# Plan 016: see what is in a deleted folder

Status: asked for by the user 2026-12-29.

## Slice

39. A folder in the trash shows what is in it.
    - A Contents button lists its folders and files, with their sizes. A folder in it opens the same way.
    - API: `GET /api/trash/{id}/contents?path=` lists one folder. The path is where it was, and without one it
      is the deleted folder itself.
    - What someone may not view is left out, and asking for a hidden folder answers as for one that is not there.

## Not in this plan
Restoring or deleting one file out of a deleted folder. The folder is restored as a whole.
