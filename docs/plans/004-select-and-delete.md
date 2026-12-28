# Plan 004: select files and folders, and delete the selection

Each slice is built test first. No backend change: the selection is deleted with the existing
DELETE endpoints, one request per item, as uploads are sent one by one.

12. Select files and folders.
    - A checkbox on every file and folder, and one to select all folders or all files on the page.
    - A bar says how many are selected and can clear the selection.
    - The selection is kept while paging, and dropped on opening another folder or searching.
    - Files in search results can be selected too.
13. Delete the selection.
    - Asks once, saying how many folders and files will go and naming them.
    - One failure does not stop the rest. Failures are shown with their reason and stay selected.
    - One Playwright journey.

## Done when
Tests, build and lint pass, and the Playwright journeys pass.
