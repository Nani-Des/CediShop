# CediShop

Multi-tenant e-commerce for student & small businesses in Ghana. **One codebase,
one deployment, unlimited shops** — each shop gets its own branded site
(`kofibakes.cedishop.com` or `kofibakes.com`) and never sees other shops.

See [docs/ROADMAP.md](docs/ROADMAP.md) for the module-by-module build plan.

## Quick start

```bash
npm install
cp .env.example .env.local   # defaults work as-is for local dev
npm run db:migrate           # creates tables (embedded PGlite in ./.data)
npm run db:seed              # two demo shops
npm run dev
```

| URL | What you see |
|---|---|
| http://localhost:3000 | CediShop marketing site |
| http://kofibakes.localhost:3000 | Kofi Bakes storefront |
| http://amastyles.localhost:3000 | Ama Styles storefront |
| http://app.localhost:3000 | Merchant dashboard — log in as `demo@cedishop.test` / `demo12345` |

`*.localhost` subdomains resolve automatically in Chrome, Edge and Firefox.

> **Local DB note:** PGlite allows only one process at a time. Stop `npm run dev`
> before running `db:migrate` / `db:seed`. Delete `./.data` to start fresh.

## How tenant routing works

```
request ─► src/proxy.ts ─► resolveHost(host) ─► rewrite
   kofibakes.cedishop.com/p/x   →  /s/kofibakes/p/x
   kofibakes.com/p/x            →  /s/kofibakes.com/p/x   (custom domain)
   app.cedishop.com/...         →  /app/...
```

`src/app/s/[site]/layout.tsx` loads the shop and its theme, turns the theme
into CSS variables (`bg-store-primary`, `font-store`…), and every storefront
component styles itself from those. All queries in
`src/db/queries/storefront.ts` are scoped by `tenantId` and cached with
`use cache`, tagged `tenant:<id>`.

## Project layout

```
src/
  proxy.ts                  host → tenant routing
  app/
    page.tsx                platform marketing site
    s/[site]/               storefront (one per shop, themed)
    app/                    merchant dashboard (app.cedishop.com)
      (auth)/               login, signup
      new-shop/             create-a-shop wizard
      (dashboard)/          home, settings (sidebar layout)
      actions.ts            Server Actions: auth + shop create/update
    admin/                  super admin         (Module 10)
  components/store/         storefront UI
  db/schema.ts              all tables (every business table has tenant_id)
  db/queries/               tenant-scoped data access
  lib/platform.ts           root domain, reserved subdomains, host parsing
  lib/theme.ts              palettes, fonts, CSS variable mapping
  lib/auth/                 password hashing, DB sessions, data access layer
  lib/validation.ts         zod schemas, Ghana phone normalisation
scripts/                    migrate, seed, test runner
drizzle/                    generated SQL migrations
```

## Auth model

- Merchants sign in at `app.` with email + password (scrypt hashes).
- Sessions live in the `sessions` table; the cookie holds a random token and
  only its SHA-256 hash is stored. The cookie is host-only, so it is never sent
  to storefront subdomains or custom domains.
- `src/proxy.ts` does a cheap "is there a cookie?" redirect; the real check is
  `requireUser()` / `requireShop()` / `requireOwner()` in `src/lib/auth/dal.ts`.
- The proxy reads `x-forwarded-host` before `host` — needed so Server Action
  redirects (which Next.js re-renders via an internal fetch) reach the right app.

## Database

- **Local:** leave `DATABASE_URL` empty → embedded PGlite (real Postgres in WebAssembly), no install needed.
- **Production:** set `DATABASE_URL` to a Supabase or Neon Postgres connection string.
- Changing the schema: edit `src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Unit tests (`*.test.ts` under `src/`) |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:generate` | Create a migration from schema changes |
| `npm run db:migrate` / `db:seed` / `db:studio` | Apply migrations / demo data / browse DB |

## Deploying (later, Module 12)

Vercel + Supabase. Add `cedishop.com` **and** `*.cedishop.com` to the Vercel
project (wildcard domains require Vercel nameservers), set
`NEXT_PUBLIC_ROOT_DOMAIN=cedishop.com` and `DATABASE_URL`.
