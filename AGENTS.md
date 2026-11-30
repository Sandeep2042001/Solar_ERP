<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project conventions (Solar EPC ERP)

- Spec: "Solar EPC ERP: Phase 1 Specification for Development" (PDF) is the source of truth.
- Data access: server components / server actions use `createClient()` from `src/lib/supabase/server.ts` (acts as the user; RLS applies). Check permissions with `requirePermission(module, action)` / `can()` from `src/lib/auth.ts` as well.
- Do not return a Supabase query builder from an `async` function: it is a thenable and gets executed. Build queries synchronously (see `src/lib/leads-query.ts`).
- Business rules live in Postgres triggers/constraints too (`supabase/migrations`). Add new schema as a NEW migration file; never edit an applied one.
- Money: numeric(12,2) in DB; format with `formatINR` (lakh grouping). Dates: `formatDate` → DD MMM YYYY. Labels: `src/i18n/en.ts`.
- UI kit: `src/components/ui` (Button, StatusPill green/amber/red, StatTile, PageHeader, Field). Colors from the design tokens in `globals.css`.
- `cacheComponents` is intentionally off; pages are dynamic.
