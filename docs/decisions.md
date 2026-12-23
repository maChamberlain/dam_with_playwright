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
