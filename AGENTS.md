# Agent Guide

## Verify before reporting a PR

- Use Node 24+. Run `npm ci` first in a fresh checkout.
- Before saying a PR is ready or merging, run all three checks locally: `npm run lint`, `npm test`, `npm run test:e2e`.
- If a check cannot run, report it as `NOT RUN` with the reason. Never call a PR ready on partial checks.
- Keep failure output intact (do not pipe through `tail`/`head` when diagnosing).

## Where things live

- Event defaults, validation, theme CSS and copy keys: `src/config/event-config.js`.
- Unified event settings read/write model: `src/domain/event-settings.js`.
- Transaction helper: `src/db/transaction.js`. Use `withTransaction`; never write `BEGIN`/`COMMIT`/`ROLLBACK` elsewhere in `src/`.
- Competition rules, grouping and knockout invariants: `src/domain/competition-plan.js`.
- Database schema/migrations: `src/db/schema.sql`, `src/db/migrate.js`, `src/db/sqlite.js`.
- Public pages/scripts/styles: `public/`. No hardcoded Chinese copy or hex colors; use config `copy` keys, labels, or theme CSS variables. `npm run lint` enforces this.

## Tests

- Unit/integration: `tests/domain`, `tests/integration`; static UI checks: `tests/static-ui-contract.test.js`.
- E2E uses a temporary SQLite database created per run by `playwright.config.js` (`E2E_DATABASE_PATH`). Do not add a fixed `.local-data` E2E database path or manual table-delete lists; use `resetDatabase()` from `tests/e2e/database.js`.
- `scripts/check.js` is the lint/static guard; its fixture tests live in `tests/domain/check-script.test.js`.

## Change discipline

- One source of truth per fact. When adding config, name every writer/reader and retire the old writer.
- When changing capabilities or config schema, update `README.md`, `CONTEXT.md`, `CONTRIBUTING.md` and `docs/architecture-and-domain.md` in the same PR.
- Keep public responses scoped: anonymous endpoints need response-key whitelist tests.
- Use `write`/`edit` tools for file edits; put one-off files in scratch and clean them up.
