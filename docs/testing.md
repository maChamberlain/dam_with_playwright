# Testing strategy

[Back to the README](../README.md)

This says which kind of test to write, and when a unit test is the right one. [Development](development.md#run-the-tests) has the commands to run them all.

## The short version

**Test behaviour through the real app first. Add a unit test for logic with many cases that needs no storage.**

Most of the backend reads and changes stored content. A unit test of that would have to fake the store, and could pass while the app is broken. So those parts are tested through the API, with the real store.

| Kind | What it is for | Written in | Where |
| --- | --- | --- | --- |
| **Unit** | Rules and calculations with many cases | Language of the code | `backend/src/test/`, `frontend/src/*.test.ts` |
| **Backend with a store** | What cannot be seen or tried through the API | Java | `backend/src/test/` |
| **Page** | What someone sees and does, with a simulated server | TypeScript | `frontend/src/*.test.tsx` |
| **API** | Every request, and what it refuses | TypeScript | `e2e/tests/api/` |
| **Journey** | A whole task in the browser | TypeScript | `e2e/tests/` |

## When to write a unit test

Write one when all of these are true:

- **It decides or calculates something.** It does not only pass data on.
- **It has more cases than you would want to send as requests,** or needs something a request cannot control, such as the time.
- **It needs no store, server or browser,** or can be split so that it does not.

Otherwise, use the first of these that can show the behaviour: an API test, then a page test for what only the page does, then a journey for a task that crosses several screens. Use a backend test with a store for what the API cannot show, such as files on disk, a restart or an older store.

Do not write a unit test for a controller, for code that only reads or writes nodes, or for something that an API test already covers well.

## The unit tests there are

| Test | What it covers | Why it is a unit test |
| --- | --- | --- |
| `PermissionRulesTest` | What someone may do, from the settings on the way to a file | Every set of permissions, above every other one: 1,024 pairs |
| `SignInGuardTest` | The wait after wrong passwords | It moves a clock of its own, so it does not really wait |
| `sizes.test.ts` | Sizes as people read them, such as `1.0 MB` | The cases are at the edges, such as 1,023 bytes |

`AccountServiceTest` is close to one. It uses a real store in memory, as it is about the first and the last owner, which the API tests cannot try on the server they share.

## How to make code fit for a unit test

Keep the decision apart from fetching what it needs. Permissions are the example:

- `PermissionRules` decides. It is given the settings, and knows nothing of files or the store.
- `Access` reads the settings from the store and asks `PermissionRules`.

Only split code like this when the logic is worth testing by itself.

For the time, take a `Clock` in the constructor, as `SignInGuard` does. Never wait in a unit test.

## A unit test is only half

It shows that the rule is right, not that anyone asks it. For each rule there is also an API test that shows it is used:

| Rule | Unit test | Is it used? |
| --- | --- | --- |
| Permissions | `PermissionRulesTest` | `e2e/tests/api/permissions.spec.ts` tries the requests with different permissions |
| Wait after wrong passwords | `SignInGuardTest` | `e2e/tests/api/session.spec.ts` signs in wrongly five times |

A new request that touches content needs a line in the list of `permissions.spec.ts`, and in the list of requests without an account in `session.spec.ts`.

## How to write one

- Write it first, and see it fail for the right reason. See the [project rules](rules/project-rules.md).
- Name it after the behaviour: `theClosestSettingCountsForAGeneralUser`, not `testAllowed`.
- Use a table of cases when only the values differ: `@ParameterizedTest` in Java, `test.each` in TypeScript. Give each case a name that says what it is about.
- Include the edges and the refusals, not only what works.
- Do not start Spring, and do not use mocks. If it seems to need a mock, split the code or write an API test.
- Never change a test only to make it pass.

There is no target for coverage. What counts is that each rule and each refusal has a test that fails without it.

## Run only the unit tests

They take a few seconds. In `backend/`:

```sh
./mvnw test "-Dtest=PermissionRulesTest,SignInGuardTest"
```

In PowerShell, write `.\mvnw.cmd` in place of `./mvnw`. In `frontend/`:

```sh
npx vitest run src/sizes.test.ts
```

Before a commit, run all the suites.
