# Plan 001: first version

## In scope
Folders, upload, list with thumbnails, metadata editing.

## Later
Versioning, permissions, workflows.

## Slices (each built test first, backend then UI then e2e)
0. Setup: JDK, scaffold the three modules, one passing test in each.
1. Folders: create and list.
2. Upload a file into a folder (binary and basic metadata).
3. List assets in a folder, with pagination.
4. Thumbnails for images, generated asynchronously.
5. View and edit metadata (title, description, tags).

## Done when
Each slice has passing unit/integration tests and one Playwright journey.
