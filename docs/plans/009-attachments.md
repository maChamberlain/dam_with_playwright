# Plan 009: attachments, text documents that belong to a file

For example agent-rules.md, with rules for an agent that edits the file.

20. Add, view, edit and delete attachments.
    - Each has a name and text. The name's ending gives the type: Markdown, JSON, YAML or plain.
    - JSON must be valid. At most 20 for each file, and 256 KB each.
    - Stored under the file, so they stay with it through a rename, a move, the trash and a restore.
      They are not files themselves, so lists do not show them.
    - A file in the API names its attachments, so that a client fetches only the text it needs.
      - GET /api/assets/attachments?path= lists them
      - GET /api/assets/attachments/content?path=&name= gives the text
      - PUT /api/assets/attachments?path=&name= creates or replaces one; the body is the text.
        With If-None-Match: * it only creates.
      - DELETE /api/assets/attachments?path=&name=
    - The details panel lists them and can edit them, or load one from a text file.
21. Search finds files by the names and text of their attachments.
    - Through a full-text index (oak-lucene, approved), updated as part of saving.
    - Every word must be in one attachment, whole or as the start of a word, in any order.
    - Files found by name, title or tag come first, then the best matches among attachments.
    - Each result says which attachments matched.
22. Replace the contents of a file, keeping its name, details and attachments.
    - PUT /api/assets/content?path= with the new file. The thumbnail is made again.

Left out: search by meaning (vectors), text inside the files themselves, versions, rules for a whole
folder, permissions.

## Done when
Backend, UI and Playwright tests, build and lint pass.
