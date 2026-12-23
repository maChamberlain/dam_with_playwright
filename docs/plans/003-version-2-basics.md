# Plan 003: version 2, the basics

## In scope
Download, rename and move, search, multi-file upload, a clearer layout.

## Later
Permissions and sign-in, versioning, workflows. Also: EXIF rotation, disk clean-up, large
folders, retrying thumbnails, edit conflicts.

## Slices (continuing from slice 6, delete)
Each is built test first (skills: tdd-cycle, jcr-testing, ui-testing, playwright), backend then
UI then one Playwright journey, and ends with a checkpoint.

7. Download a file and open an image at full size.
   - GET /api/assets/content?path= sends the file as an attachment with nosniff.
   - It is shown in the browser (inline) only if the bytes really are PNG, JPEG, GIF or BMP;
     the type the uploader claimed is not trusted.
8. Rename and move files and folders.
   - Never overwrites (409). A folder cannot move into itself. The top folder stays put.
   - Metadata and thumbnails stay with the file.
9. Search all folders by file name, title or tag, ignoring case, with paging.
   - JCR-SQL2 with bind variables, backed by an Oak index. No search inside file contents,
     which would need a new dependency.
10. Upload several files at once, by picking them or dragging them onto the page.
    - One failure does not stop the rest; each failure is shown with its file name.
11. Layout: clear header, folder and file areas, thumbnail grid or table that fits a narrow
    window, light and dark. Plain CSS, no new dependency. Existing tests stay unchanged.

## Done when
Each slice has passing tests, build and lint, and a Playwright journey (layout: the existing
journeys pass and screenshots are checked by eye).
