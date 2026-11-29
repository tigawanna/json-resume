<!-- intent-skills:start -->

## Skill Loading

Use the repository’s installed Intent. If it is unavailable, report the missing dependency instead of downloading a replacement.
Before editing files for a substantial task:

- Run `pnpm exec intent list` from the workspace root to see available local skills.
- If a listed skill matches the task, run `pnpm exec intent load <package>#<skill>` before changing files.
- Use the loaded `SKILL.md` guidance while making the change.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.

<!-- intent-skills:end -->

# Agent guide

Load a project skill before changing the matching code. Intent skills above cover library APIs. Repo skills cover how this codebase is put together:

- `tanstack-src-layout` — where files go under `apps/web/src/`
- `web-ui` — routes, React Query, forms, styling, client types
- `hono-api` — legacy `apps/api` Hono maintenance/migration only; not new product/auth work
- `nest-app` — `apps/nest` DTOs (drizzle-zod + nestjs-zod), auth guard and roles, rate limits
- `urgentry` — local error store (`pnpm --dir apps/web urgentry`)

Start with `docs/README.md` for the active knowledgebase. Nest references live in
`docs/nestjs/`, web/frontend guides in `docs/web/`, and cross-cutting architecture
in the `docs/` root. Code-local READMEs remain implementation maps.

## Active migration

- Branch: `feat/firebase-auth-gcp`. Read `docs/firebase-auth-gcp-migration.md`
  before auth, entitlement, gateway, or deployment work. Admin user/claim/ban
  work must also follow `docs/nestjs/firebase-admin-user-management-plan.md`.
- `docs/do-not-reference/**` is archived history. Never use it for architecture,
  commands, environment variables, or implementation decisions.
- `apps/nest` is the current product/auth backend. `apps/api` is legacy Hono;
  `apps/aws` is legacy infrastructure. Do not add new product/auth code there.
- Client auth must go through `apps/web/src/services/auth/`; Firebase SDK wrappers
  belong in `apps/web/src/lib/firebase/`. Better Auth remains the temporary
  default until the Firebase adapter and Nest bearer guard reach parity.
- GCP Pulumi code, when added, belongs in `apps/gcp`; that package does not exist
  yet. Do not deploy, run scheduled jobs, or use production credentials unless
  the user explicitly authorizes it.
- In the target topology, API Gateway validates Firebase JWTs but does not
  authorize custom claims. Premium/waitlist/admin enforcement stays in Nest;
  Postgres remains the source of truth. Never put Admin credentials or
  service-account JSON in the repo.

## Stack

React 19 (compiler; no `useMemo` / `useCallback`), Tailwind CSS v4, TanStack Router / Query / Form, NestJS in `apps/nest` for product/auth, legacy Hono RPC in `apps/api`, Firebase Authentication as the migration target, Better Auth as the transitional adapter, DaisyUI themes, shadcn/ui, Zod v4 (`z.email()`, `z.url()`), Sonner, Lucide. Urgentry is the local Sentry-compatible store via `VITE_SENTRY_DSN`; do not read `~/.urgentry` SQLite. Vite+: `vp dev` / `vp build` for web and libraries, `vp pack` for the legacy Hono Node bundle, and `nest build` for `apps/nest`. The planned GCP deployment will use Pulumi in `apps/gcp`; AWS/CDK and Workers are not active targets.

## Always

- One named object parameter for functions and components. Positional args only to match a required third-party signature.
- One ternary for a yes/no choice. More than three outcomes, or any nested ternary, uses `if` / `else if` or `switch`.
- Group related files in a named folder. Do not keep adding loose files to `utils/`, `hooks/`, `lib/`, or `modules/`.
- Keep files under ~150 lines, with 200 as the hard ceiling. When a file outgrows that, split it by responsibility into a named folder (for example `route.ts`, `list.ts`, `schema.ts`, `helpers.ts`, `*.test.ts`) instead of growing one file or adding loose siblings.
- New product/auth backend code goes in `apps/nest`; use `apps/api` only for an explicitly requested legacy Hono migration (`hono-api`). Do not add `createServerFn`, `src/routes/api/*`, or `*.server.ts` data access.
- `import type` only for `@api/*`. No `any` and no casts that hide type errors. `catch` and `onError` use `unknown`.
- Schema changes go through Drizzle. Do not hand-edit SQL migrations unless explicitly allowed. Do not edit `auth.schema`; `auth:migrate` generates it.
- Invalidate React Query with `meta.invalidates`. Do not call `invalidateQueries` inside `onSuccess`.
- Keep one active migration plan. When a document is superseded, move it under
  `docs/do-not-reference/`, prepend the archive warning, and update inbound links.
- `pnpm quality` currently runs mutating `vp fmt .`; do not use it as a read-only
  gate. Run `pnpm lint`, `pnpm check-types`, affected tests/builds, and
  `pnpm exec vp fmt <touched-files> --check`. Use PGBoxDB for E2E; never substitute
  Docker or the persistent development database.

## Drizzle reads

Push filtering, joining, and shaping into one SQL statement. Do not issue a query per row when a join can load the graph, and do not reshape rows in JavaScript when the select can return the shape.

- A simple relation (`with`, column omit, limit) uses `db.query`.
- Anything the relational API cannot express as one join — extra filters on the joined table, aggregates, custom nesting — uses `db.select` plus `innerJoin` / `leftJoin`. Spread `getTableColumns` (drop columns you do not want) and pass the related table, or a subset of its columns, as a nested field so the result stays typed: `{ ...eventColumns, user }`.
- Do not write the whole statement in `sql`. That drops the schema types. `sql` is only for a single selected field or a fragment inside `where` / `orderBy` when the query builder has no equivalent.
