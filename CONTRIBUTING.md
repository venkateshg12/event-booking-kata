# Contributing

## Setup

Follow [Getting started](README.md#getting-started). For the tests also start the test services and create the test tables:

```bash
docker compose up -d --wait db-test redis-test
DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm --filter @event-booking/api db:deploy
```

## Checks

Run these before committing. CI runs the same ones on every push.

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @event-booking/web e2e
```

`pnpm format` fixes formatting. The browser tests need Chromium once: `pnpm --filter @event-booking/web exec playwright install chromium`.

After changing `packages/shared`, rebuild it so the other packages see it: `pnpm --filter @event-booking/shared build`.

## Test first

Work in small groups: commit the failing tests, then the code that makes them pass. Do not weaken an existing assertion to make a change fit.

## Branches and commits

The main branch is `main`. Commit subjects are short and start with a prefix: `test:`, `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `perf:` or `ci:`. Where AI helped, add one line saying how, then a `Co-authored-by:` line.

## Changing the database

Edit `apps/api/prisma/schema.prisma`, then make a migration with `pnpm --filter @event-booking/api db:migrate`. `Event.name` uses a case-insensitive type and collation that exist only in the migration SQL, so keep them if a migration touches that column.

## Pull request checklist

- [ ] Tests for the change, seen failing first
- [ ] All checks above pass
- [ ] Docs updated: [decisions](docs/decisions.md) for a new rule, [architecture](docs/architecture.md) for a structural change
- [ ] New settings added to the `.env.example` of the app that reads them
- [ ] No secrets committed
