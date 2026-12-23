# Decisions

## 2026-12-23
- Backend is Spring Boot with embedded Oak: easy to test, suits TDD.
  Rejected: Apache Sling (more to learn), AEM (needs a licence).
- Frontend is React: suits an interactive SPA.
- First version scope: see plans/001-first-version.md.
- Keep tools and caches on F:, not C: (user preference).
- Versions: Java 21, Spring Boot 4.2.1, Oak 2.8.0, React 19, Vite 8, Vitest 5, MSW 3.
- Playwright is pinned to 1.64.0 to reuse the browsers already installed; newer
  releases would download more to C:. To upgrade, set PLAYWRIGHT_BROWSERS_PATH on F:.
- Oak uses its in-memory store for now, so content is lost on restart.
  Pick a persistent store before real use.
- Folder creation is synchronized: Oak merges identical concurrent adds, so duplicates would report success. Revisit before running more than one server.
- Storage (replaces the in-memory note above): Oak Segment Tar node store plus a file data
  store for binaries, in `dam.repository.dir` (default backend/data/, not committed).
  Simplest persistent setup for one server, with no database to install. Tests use memory.
- Uploads are limited to 100 MB per file, enforced by the backend (413).
- Uploading never overwrites: a name already in use is a 409. Versioning is a later plan.
- A file's type is what the client sends and is not verified. Check it before serving files.
- Added oak-segment-tar, oak-blob-plugins, jackrabbit-data 2.22.5 and metrics-core 3.2.6
  (Oak needs the last two but does not bring them in).
- jsdom pinned to 30.1: Vitest 5.1.2 cannot read files under jsdom 31. Upgrade once it can.
- The one-server limit on duplicate checks now covers files and folders (DamContent.addChild).
- Asset lists use offset and limit (default 20, maximum 100) and return the total. Simple for
  page buttons; a change between two requests can shift items across pages.
- Listing reads all children of a folder to sort by name and count them, with no query or index.
  Revisit when folders hold thousands of files.
