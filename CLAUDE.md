# playwright-dam

A JCR-based digital asset management (DAM) app, built test first.

## Stack
- backend/: Java, Spring Boot, embedded Apache Jackrabbit Oak, Maven wrapper
- frontend/: React, TypeScript, Vite
- e2e/: Playwright

## Start here
Read docs/progress.md. Read the current plan in docs/plans/ only if you need it.

## Rules
Follow docs/rules/project-rules.md.

## Commands
- Quiet run: `bash scripts/run-quiet.sh <name> <command...>`
- Backend: `cd backend && bash ../scripts/run-quiet.sh backend ./mvnw -B -q test`
- Frontend: `cd frontend && bash ../scripts/run-quiet.sh frontend npm test` (also `npm run build`, `npm run lint`)
- E2E: `cd e2e && bash ../scripts/run-quiet.sh e2e npm test` (starts both servers; if ports 8080 and 5173 are in use, put `E2E_PORT_OFFSET=10000` before `bash`)
