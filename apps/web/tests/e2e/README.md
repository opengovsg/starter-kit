# E2E tests

Run with `pnpm --filter @acme/web e2e` (Docker required; containers start in globalSetup), or `e2e:ui` for UI mode. CI runs the same suite against a production build. The recommended VS Code extension (`ms-playwright.playwright`) runs and debugs single tests and picks locators.

`pnpm --filter @acme/web bombadil` is a **sample**, not a ship check: Bombadil mashes the sign-in wizard for a time box (`BOMBADIL_TIME_LIMIT`, default 1m locally / 5m in CI) and checks invariants. Custom OTP actions use `data-testid` locators and are weighted below `defaultActions` so the walk is mostly clicks, not a scripted login. A green run means that sample found nothing unexpected: tRPC `loggerLink` `console.error` for `auth.email.login` / `auth.email.verifyOtp` is ignored because those mutations log expected `BAD_REQUEST`. When the wizard is gone, `Wait` / `Reload` stay in the tree so the walk cannot stall with `no actions available`. Playwright e2e stays the merge gate. CI runs it with `continue-on-error`. Spec: `tests/bombadil/specification.ts`. Replay a trace with `pnpm exec bombadil browser inspect tests/bombadil/artifacts/trace` (or `browser test --reproduce`).

## Layout

| Path | Holds |
| --- | --- |
| `test.ts` | Playwright `test` plus one fixture per page object (`async ({ admin }) => …`) and the end-of-test accessibility scan. Register a new page object here. |
| `<feature>/` | One folder per feature (`auth/`, `admin/`, `public/`): its tests and the page objects only it uses. |
| `<feature>/<screen>.e2e.ts` | Tests, named after the screen they drive (`sign-in.e2e.ts`), not the assertion. Several scenarios per file. |
| `<feature>/<screen>.po.ts` | Page object for **one** screen: locators, actions and `expect*` assertions (`SignInPO`). |
| `helpers/` | Helpers shared across features. Move a page object here once a second feature needs it. |
| `helpers/auth.ts` | `ROLES`, `TEST_EMAILS`, `roleTag`. |
| `helpers/<entity>.db.ts` | Read-only queries for persisted state. |
| `helpers/<entity>.factory.ts` | Writes a test needs: create rows with unique `randomUUID()` defaults and overrides, or set state the UI can't (`setKnownOtp`). |
| `helpers/<entity>.expect.ts` | Assertions over `.db.ts` getters. |
| `helpers/a11y.expect.ts` | `expectNoA11yViolations(page)`: axe against WCAG 2.1 A/AA. |
| `helpers/network.ts` | `page.route` stubs for failures and external services CI can't reach. |
| `global-setup.ts` + `setup/` | Runs once per run: start containers, reset DB, seed users. One module per job. |
| `auth.setup.ts` | Mints one role's session cookie per `setup:<role>` project; runs only when selected tests need that role. |
| `../bombadil/` | Advisory UI fuzzer example (`specification.ts` + Playwright harness that only starts the e2e app). |

## Rules

- **Data**: the DB is reset once per run, not per test, and tests run in parallel. Create your own data through a factory; never rely on another test's data or an empty table.
- **Auth**: tag a `test.describe` with `{ tag: roleTag('user') }` to run it signed in. Untagged tests run signed out. To add a role, extend `ROLES` and `TEST_EMAILS`; its user, setup project and test project follow.
- **Accessibility**: axe also runs on the page each passing test ends on. Opt out with `test.use({ a11y: false })` only for a deliberately broken page.
- **Page objects**: a PO wraps `page.goto` only when it's the canonical entry onto its screen. One-off calls (`page.reload()`, `page.goto` to a screen without a PO, `expect(page).toHaveURL`) stay inline in the test.
