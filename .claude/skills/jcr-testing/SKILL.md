---
name: jcr-testing
description: Use when writing backend code or tests that touch JCR or Oak (nodes, node types, queries, binaries).
---
- Test repository code against a real in-memory Oak repository, not a mocked Session.
- Give each test a fresh repository, or a unique root node. Log out sessions and shut the repository down afterwards.
- Sessions are not thread safe: one per request or task.
- Call session.save() and verify from a second session, so unsaved changes cannot pass a test.
- Queries: use JCR-SQL2 with bind variables, never string concatenation. Define an Oak index for each production query.
- Controllers: test over HTTP in TypeScript, in e2e/tests/api/; assert on the JSON contract, not node structure.
- Async work (thumbnails): wait on a condition, never a fixed sleep.
- Check Oak APIs against the version in pom.xml before using them.
- Add asset-tree nodes through DamContent.addChild: it locks, refreshes the session and rejects duplicate names.
- Tests run in memory (src/test/resources/config/). Only restart tests use a temp directory (see PersistenceTest).
