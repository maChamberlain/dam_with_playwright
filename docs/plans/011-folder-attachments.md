# Plan 011: attachments on folders, which count for the files inside

For example agent-rules.md on /Marketing, for an agent that edits any file in it.

24. Attach text to a folder, or to All assets.
    - The same names, types and limits as for a file, at /api/folders/attachments.
    - They stay with the folder through a rename, a move, the trash and a restore.
    - Restoring a folder into one that has taken its place keeps the attachments of both. One whose
      name is taken gets a number.
    - A folder with only attachments is not empty, so it is only deleted when asked to.
    - The folder panel has a section for them, closed until it is wanted.
25. Search shows folders whose attachments match, above the files, with "Found in". Files are not
    listed for what is attached to their folder, as one match could list hundreds.
26. Everything that counts for a file.
    - GET /api/assets/attachments/applying?path= lists the attachments of All assets, then of each
      folder on the way, then of the file, and says where each is from. &text=true adds the text,
      so an agent needs one request.
    - Nothing is merged or hidden when names are the same. The closest is last.
    - The details of a file show which come from folders, with a way to open the folder.

Left out: attachments that do not count for the files inside, and searching folders by name.

## Done when
Backend, UI and Playwright tests, build and lint pass.
