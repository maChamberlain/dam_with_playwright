# Plan 002: delete files and folders

- DELETE /api/assets?path= removes a file and its thumbnail.
- DELETE /api/folders?path= removes an empty folder; with recursive=true, everything in it too.
  The asset root cannot be deleted.
- UI: "Delete file" in a file's details, "Delete folder" inside an open folder. Both ask first.
- Built test first: backend, UI, one Playwright journey.
