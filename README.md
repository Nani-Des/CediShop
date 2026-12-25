# CediShop

Multi-tenant e-commerce for student & small businesses in Ghana. **One codebase,
one deployment, unlimited shops** — each shop gets its own branded site
(`kofibakes.cedishop.online` or `kofibakes.com`) and never sees other shops.

See [docs/ROADMAP.md](docs/ROADMAP.md) for the module-by-module build plan.

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase values (see below)
npm run db:migrate           # creates tables + auth trigger in Supabase
npm run db:seed              # two demo shops (+ demo merchant if SUPABASE_SECRET_KEY is set)
npm run dev
```

| URL | What you see |
|---|---|
| http://localhost:3000 | CediShop marketing site |
| http://kofibakes.localhost:3000 | Kofi Bakes storefront |
| http://amastyles.localhost:3000 | Ama Styles storefront |
| http://app.localhost:3000 | Merchant dashboard — `demo@cedishop.test` / `demo12345` (created by the seed when `SUPABASE_SECRET_KEY` is set) |

`*.localhost` subdomains resolve automatically in Chrome, Edge and Firefox.

### One-time Supabase setup

1. **Connection strings** → `DATABASE_URL` (transaction pooler, 6543) and
   `DATABASE_MIGRATION_URL` (session pooler, 5432). URL-encode special
   characters in the password (`$` → `%24`) and don't add `?pgbouncer=true`.
2. **API keys** → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (browser-safe) and,
   optionally, `SUPABASE_SECRET_KEY` (scripts only — never `NEXT_PUBLIC_`).
3. **Authentication → URL Configuration**: Site URL `http://app.localhost:3000`;
   add Redirect URL `http://app.localhost:3000/**` (and your production
   `https://app.cedishop.online/**` later). Email links won't work without this.
4. **Google sign-in** (optional — the button explains it's off until you do this):
   - Google Cloud Console → APIs & Services → Credentials → *Create OAuth client ID* → Web application.
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
   - Supabase → Authentication → Sign In / Providers → Google → enable, paste the Client ID and Secret.
5. **Cloudinary** (product photos & logos): create a free account at cloudinary.com,
   then copy the *Cloud name*, *API key* and *API secret* from the dashboard into
   `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   Restart `npm run dev` afterwards. Until then, everything works except uploads.
6. **Before launch:** Authentication → SMTP → use your own provider (e.g. Resend).
   Supabase's built-in email is heavily rate-limited and meant for testing.

## How tenant routing works

```
request ─► src/proxy.ts ─► resolveHost(host) ─► rewrite
   kofibakes.cedishop.online/p/x   →  /s/kofibakes/p/x
   kofibakes.com/p/x            →  /s/kofibakes.com/p/x   (custom domain)
   app.cedishop.online/...         →  /app/...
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
    s/[site]/               storefront (one per shop, themed): home, /p, /c, /search,
                            /cart, /checkout, /book, /order/[id], plus sitemap.xml and robots.txt
    s/store-actions.ts      Server Actions for shoppers: refresh cart, place order, book, pay now
    api/paystack/webhook/   Paystack payment notifications (signed)
    api/cron/*/             timed jobs, scheduled in vercel.json (see Timed jobs)
    app/                    merchant dashboard (app.cedishop.online)
      (auth)/               login, signup, forgot/reset password, check-email
      auth/callback/        landing route for Supabase email links
      new-shop/             create-a-shop wizard
      (dashboard)/          home, products (+ categories), orders, bookings,
                            design, settings, staff, plan
      actions.ts            Server Actions: auth + shop create/update
      catalog-actions.ts    Server Actions: products, categories, uploads, logo
      payment-actions.ts    Server Actions: payout account, payment options
      domain-actions.ts     Server Actions: connect, check, disconnect a shop's own domain
      plan-actions.ts       Server Action: pay for Pro (plan-return/ is where Paystack sends them back)
      staff-actions.ts      Server Actions: invite, accept, remove helpers
      invite/[token]/       where an invited helper joins a shop
      order-actions.ts      Server Action: move an order along (accept, ready, complete, cancel)
    admin/                  super admin (admin.cedishop.online): overview, shops, suspend, plans
  components/store/         storefront UI (sections.tsx = homepage sections & heroes)
  db/schema.ts              all tables (every business table has tenant_id)
  db/queries/               tenant-scoped data access
  db/orders.ts              placeOrder: the checkout transaction
  db/bookings.ts            free times, placeBooking, the merchant's agenda
  db/payments.ts            start/confirm Paystack payments, expire unpaid orders
  db/plans.ts               Pro payments, reminders
  db/staff.ts               helpers and invites
  db/admin.ts               the only queries that read across shops (admin area)
  db/domains.ts             connecting a shop's own domain, health checks
  db/domain-redirects.ts    which domain a CediShop address forwards to (used by the proxy)
  db/discounts.ts           checking and managing discount codes
  db/sales.ts               Sales page figures; `isSale` decides what counts as a sale
  db/rate-limit.ts          how often something may be tried
  db/cleanup.ts             deletes photos nothing uses any more
  db/notify.ts              order alerts (SMS + email), each attempt logged
  lib/platform.ts           root domain, reserved subdomains, host parsing
  lib/theme.ts              palettes, fonts, CSS variable mapping
  lib/auth/dal.ts           requireUser / requireShop / requireOwner / requireAdmin
  lib/supabase/             Supabase clients (server, proxy session refresh)
  lib/validation.ts         zod schemas, Ghana phone normalisation
  lib/images.ts             Cloudinary URL resizing + "is this shop's own upload?" check
  lib/cloudinary.ts         signed-upload tickets (server only)
  lib/fulfillment.ts        a shop's pickup/delivery options, delivery areas
  lib/discounts.ts          what a discount code takes off (pure rules)
  lib/analytics.ts          periods and columns on the Sales page (pure rules)
  lib/booking.ts            opening hours, free times, capacity (pure rules)
  lib/payments.ts           commission, payment choices, references (pure rules)
  lib/paystack.ts           Paystack API client + webhook signature check
  lib/domains.ts            reading a domain name, DNS record names (pure rules)
  lib/plans.ts              prices, limits, when Pro ends (pure rules)
  lib/vercel.ts             Vercel domain API, DNS lookup
  lib/order-status.ts       order workflow: allowed steps, labels
  lib/monitoring/           error reports to Sentry, without personal details
  lib/cron.ts               wrapper for timed jobs (secret, error reports)
  lib/messages.ts           SMS/email wording (GSM-7 safe)
  lib/sms.ts, lib/email.ts  Arkesel and Resend clients
scripts/                    migrate, seed, admin (who may open the admin area), test runner
drizzle/                    generated SQL migrations
```

## Auth model (Supabase Auth)

- **Supabase Auth** owns identity: sign-up, login, email confirmation,
  password reset, sessions. **Our tables** own everything else, via Drizzle.
- A trigger on `auth.users` (`drizzle/0001_auth_user_trigger.sql`) creates the
  merchant's row in `public.users` with the same id on sign-up.
- `src/proxy.ts` refreshes and verifies the Supabase session (`getClaims()`) on
  every `app.` request; pages re-check via `requireUser()` / `requireShop()` /
  `requireOwner()` in `src/lib/auth/dal.ts`.
- Auth cookies are host-only on `app.`, never sent to storefronts.
- **Row Level Security is on for every table with no policies**, so Supabase's
  Data API (publishable key) can't touch shop data. The server connects as the
  table owner and isn't affected.
- The proxy reads `x-forwarded-host` before `host` — needed so Server Action
  redirects (which Next.js re-renders via an internal fetch) reach the right app.

## Storefront themes

- A shop's look = **template** (`classic` | `bold` | `minimal`) + **colours/font**
  (Settings) + **sections** (Design page: order, show/hide, text) + **banner photo**.
- The store layout sets `data-template` and CSS variables on its root. Components
  vary by template with the `classic:` / `bold:` / `minimal:` Tailwind variants
  and the `rounded-store` radius (defined in `globals.css`) — one component set,
  three looks. The hero is the exception: it renders a per-template layout.
- SEO per shop: canonical URLs and Open Graph on the shop's own address
  (`shopBaseUrl`, custom domain when connected), the logo as favicon,
  schema.org `Product` JSON-LD, `/sitemap.xml` and `/robots.txt` per shop
  (the proxy matcher lists them explicitly), search pages `noindex`, and
  `robots.txt` on `app.` / `admin.` disallows everything.

## Images (Cloudinary)

- The browser uploads photos **straight to Cloudinary**, so large files never
  pass through our server. It first asks a Server Action for a *signed ticket*;
  the signature pins the upload to that shop's folder
  (`cedishop/<tenant-id>/products` or `/branding`) and shrinks photos to max 1600px.
- When a product or logo is saved, the server accepts only image URLs from our
  Cloudinary account *and* that shop's folder.
- Pages request exactly the size they show (`imageUrl(src, width)` in
  `lib/images.ts`), in WebP/AVIF, which keeps shops fast on mobile data.

## Cart, checkout & orders

- The **cart lives in the shopper's browser** (`localStorage`, per shop address) —
  `components/store/cart-store.ts`. Prices there are only for display: before
  showing the cart and checkout, it is refreshed from the server, and items that
  were hidden, deleted or sold out are dropped with a notice.
- **Guest checkout**: name, Ghana phone (normalised; the shop's customer record is
  keyed by phone), optional email, pickup or delivery (address required), notes.
- `placeOrder` (`src/db/orders.ts`) runs in **one transaction**: takes the shop's
  next order number (row-locked, so numbers are per shop with no gaps), re-reads
  prices (if they changed since the shopper looked, the order is refused and the
  cart refreshed), reserves stock with `stock >= qty` conditional updates (two
  shoppers can't both buy the last item), upserts the customer, and saves the
  order with a snapshot of names, prices and contact details.
- Each shop chooses pickup and/or delivery in **Settings**. Delivery has one price, or a list of areas with their own
  price. The area the customer picks is saved in front of the address ("Madina: near the mosque").
- Checkout sends the total the customer saw. If ours differs (say the delivery fee just changed), the order is refused
  and the page shows the new total.
- The receipt page (`/order/<id>`) is scoped to the shop and offers a
  "send order on WhatsApp" link; merchants see orders under **Orders**.

## Discount codes

- Owners create codes under **Discounts**: percent or amount off, with an optional minimum spend, number of uses, last
  day, and once per phone number. They work at checkout and when booking.
- A code takes money off the items, never off delivery. CediShop's commission is on what's left.
- Uses are counted from orders, so a cancelled, refunded or never-paid order gives its use back. Checkouts in one shop
  run one at a time, so two customers can't both take the last use.
- If the total comes to zero, the order skips Paystack.

## WhatsApp

- Product pages have **Share on WhatsApp**. The cart has **Order on WhatsApp**, which opens a chat with the items and
  total filled in, if the shop has a WhatsApp number. Owners can turn it off in Settings.
- Those chats are not orders: nothing is saved, no stock is held and there is no commission.

## Sales page

- **Free** shows the last 7 days. **Pro** adds 30 days, 3 months and 12 months, best sellers and top customers. The
  limit is applied on the server.
- Each period is compared with the one before, up to the same point in time.

## Payments (Paystack)

- A merchant connects a **Mobile Money or bank account** in Settings → Payments.
  That creates a Paystack **subaccount** for the shop; we store its code and only
  the last 4 digits of the account.
- Shops choose what checkout offers: **pay now** (MoMo/card via Paystack),
  **pay on pickup/delivery**, or both.
- Paying online: the order is created first (stock held, payment status
  `awaiting`), then the shopper goes to Paystack. Each charge is **split**
  automatically: CediShop's commission — **5% on Free, 2% on Pro, of the items
  only** (`transaction_charge`) — and the rest to the shop's subaccount, which
  also bears Paystack's fee (`bearer: subaccount`).
- An order becomes `paid` only after we **verify the transaction with Paystack**
  (amount, currency and receiving subaccount must match). Both the return
  page (`/order/<id>?reference=…`) and the **webhook** do this; it's idempotent.
  Webhooks must carry a valid `x-paystack-signature` (HMAC-SHA512).
- Unpaid online orders expire after **30 minutes**: cancelled, stock back on the
  shelf (at checkout, and via `/api/cron/expire-orders`). Before cancelling, the
  cron job **asks Paystack** about each payment nobody came back from, so a paid
  order isn't cancelled just because the customer closed the tab and the webhook
  went missing. A payment that still arrives later brings the order back. On an
  order waiting for payment, **Check payment with Paystack** does the same at once.
- **Paid twice** (an old tab, a retried MoMo prompt): the order keeps the first
  payment and the second is **refunded automatically**, once, with a note in the
  order's history.
- Without `PAYSTACK_SECRET_KEY`, everything works except online payment.
- **Testing locally:** put `PAYSTACK_SECRET_KEY=sk_test_…` in `.env.local` and
  restart `npm run dev`. Paystack can't reach `localhost` webhooks, but the return
  page and the cron job confirm payments on their own; refunds then stay
  *Requested* (their webhook can't arrive). To test webhooks, expose the dev
  server with a tunnel (e.g. `ngrok http 3000`) and set
  `https://<tunnel>/api/paystack/webhook` in Paystack test mode.

### Refunds

- On a paid order, the owner can **Refund money**: any amount up to what's left,
  with a **note to the customer** (sent to Paystack and texted to the customer,
  and shown on their receipt). Staff can't send money back.
- Refunding everything from an open order means cancelling it (**Cancel & refund**,
  which also puts stock back), so the form only takes part of it. A **completed**
  order can be refunded in full; it becomes *Refunded*.
- Refunds are recorded in `refunds`; `orders.refunded_minor` is the running total,
  so two partial refunds can never add up to more than was paid (row lock).
- Paystack finishes refunds later. The webhook's `refund.processed` /
  `refund.failed` mark each one *Refunded ✓* or *Failed*. A failed refund gives
  the amount back to the shop so it can try again, and is reported to Sentry.
  Unrecognised refund events are reported with their field names only.
- Sales figures and the admin totals count what the shop kept (paid minus refunded).

## Order management & alerts

- Workflow: **New → Preparing → Ready** (for pickup / out for delivery) **→ Completed**,
  or **Cancelled** from any open step. Owners and staff can move orders on the order
  page; the allowed steps live in `lib/order-status.ts` and are re-checked inside a
  row-locked transaction, so stale tabs or double clicks can't skip or repeat a step.
- Cancelling puts tracked stock back. If the order was paid online, whatever hasn't
  been refunded yet is **refunded through Paystack first** (status *Refunded*); if
  Paystack refuses, nothing changes. See *Refunds* for partial refunds.
- Online orders waiting for payment can't be acted on.
- Every step is recorded in `order_events` (who, when, reason) and shown as the
  order's **History**, together with every message sent.
- **Alerts** (sent with `after()`, so they never slow a page; best-effort, one try):
  - merchant: SMS to the shop's contact phone + email to its contact email (or the
    owner's login email) for each new order — at checkout for pay-later orders,
    once paid for online orders (only once, even if the webhook and the return page race)
  - customer: confirmation SMS with the receipt link; SMS when the order is being
    prepared, ready / on its way, or cancelled (with the reason and any refund)
- SMS go through **Arkesel**, email through **Resend**. Texts are kept to plain
  GSM-7 characters ("GHS", straight quotes) — one ₵ or emoji would double the cost.
- Without `ARKESEL_API_KEY` / `RESEND_API_KEY`, messages are skipped and logged as
  "Not sent" on the order.
- The customer's receipt page shows a progress tracker and the cancellation reason.

## Services & bookings

- A product of type **service** has a duration and a place (at the shop, at the customer's, or online).
  Instead of "Add to cart" it has **Book a time** (`/book/<slug>`).
- **A booking is an order for one service** (`delivery_method = 'booking'`) plus a row in `bookings` with
  its time. Payment, commission, refunds, alerts and history all work as for orders.
- Settings → **Bookings**: opening hours per weekday, how many customers the shop can serve at once
  (shared by all its services), notice needed, how far ahead people can book, and days off.
- Times are offered every 30 minutes, if the whole service fits before closing and there's room.
  `placeBooking` (`src/db/bookings.ts`) checks again in a transaction that locks the shop's row, so
  two customers can't both take the last place.
- Workflow: **New → Confirmed → Completed**. A new booking holds its time until the merchant accepts or
  cancels it; cancelling frees it. An unpaid online booking holds its time for 30 minutes. If its payment
  arrives later and the time is gone, the order's History warns the merchant.
- Merchants see appointments by day under **Bookings**.
- Times are Ghana time, which is UTC all year.

## Custom domains

- **Pro** shops connect a domain they bought in Settings → **Your own domain**. It can be a whole domain
  (`kofibakes.com`, with `www` forwarding to it) or a subdomain (`shop.kofibakes.com`).
- We show the DNS records to add where they bought it. **Check now**, or the hourly
  `/api/cron/check-domains`, then moves it along:
  1. A TXT record with a code unique to the shop proves **ownership**. Nothing is sent to Vercel before that.
     Vercel can't tell our shops apart, so without the code one shop could claim another's domain.
  2. The domain is added to our Vercel project. If another Vercel account holds it, we show Vercel's own TXT record too.
  3. DNS must point at Vercel and `https://` must answer. Only then is `tenants.custom_domain` set.
- `tenants.custom_domain` is the one switch: routing, canonical URLs, receipt links and payment return
  addresses all follow it. Set-up progress lives in `shop_domains`.
- The CediShop address then **forwards** (307, same page) to the domain, within 30 seconds. The Design
  page's preview and forms already open on the old address keep working there.
- Carts live in the browser per address, so a cart started on the old address doesn't move along.
- If a live domain stops pointing at us for 30 minutes (two failed checks), the shop goes back to its
  CediShop address. If Vercel can't be reached, nothing changes.
- Needs `VERCEL_API_TOKEN` and `VERCEL_PROJECT_ID` (and `VERCEL_TEAM_ID` for a team project). Without
  them, Settings says domains aren't switched on.

## Plans

- **Free**: 5% commission, 1 helper. **Pro**: GHS 50 a month or GHS 500 a year, 2% commission, own domain,
  10 helpers, no "Powered by CediShop". Prices and limits are in `lib/plans.ts`, commission in `lib/payments.ts`.
- The owner pays on the **Plan** page through Paystack. The money goes to CediShop only (no subaccount).
  Nothing renews automatically; paying again adds time after the current end date.
- As with orders, a payment counts only once we have verified it with Paystack. The return page and the webhook
  both do this and the time is added once. References start with `csplan-`.
- Pro keeps working for **7 days** after it ends. Then the shop is on Free: its own domain is paused
  (the set-up is kept, so renewing brings it back).
- `tenants.plan` stays `pro` after the end date. **Never read it directly**: use `currentPlan()` or `currentPlanSql`.
- `/api/cron/plans` (daily) sends SMS and email 7 days before the end, at the end, and after the 7 extra days.

## Staff

- Owners invite helpers by email on the **Staff** page. The link works for 7 days, once, and only for that email
  address. We store only a hash of it, so it is shown once (and emailed if Resend is set up).
- Helpers can use orders, bookings and products. Design, sales, discounts, settings, payouts, staff and plan are for the owner
  (`requireOwner()`). Access is checked on every request, so removing someone works at once.

## Admin area

- `admin.<root domain>` (locally http://admin.localhost:3000) has its own login. Make someone an admin with
  `npm run admin -- grant you@example.com`; they need a CediShop account with a password. There's also `list` and `revoke`.
- **Two-step login:** after the password, admins type a code from an authenticator app. They connect the app at their
  first login. Until then, and at every login before the code, nothing in the admin area opens (`requireAdmin()`).
  Lost phone: `npm run admin -- reset-2fa you@example.com`.
- Admins see platform figures, search shops, give or end Pro, and suspend or reopen a shop. Suspending closes the
  storefront at once and tells the merchant why; they can still log in and see their orders.
- Every change is recorded in `admin_events` with who made it.

## Keeping it safe

- **Shops are kept apart** by a `tenant_id` filter in every query. `npm run test:isolation` proves it against the
  database in `.env.local`: it makes two throwaway shops, has one try to read and change the other's data, checks that
  row level security is on for every table, and that Supabase's public API gives nothing away. Run it after adding a
  table or a query, and add the new query to its list.
- **Limits** (`src/db/rate-limit.ts`) on orders, bookings, discount codes, payments, logins, sign-ups, password resets,
  invites, payout accounts and uploads. Many people in Ghana share one internet address, so limits per address are
  loose; the tight ones are per phone number, email, shop or account. `RATE_LIMITS=off` switches them off, in
  development only.
- **Security headers** are in `next.config.ts`. Only the dashboard may show a shop in a frame.
- **Error reports** go to Sentry when `NEXT_PUBLIC_SENTRY_DSN` is set. Names, phone numbers, emails, addresses, receipt
  links, cookies and form contents are removed first (`lib/monitoring/scrub.ts`). In the browser, Sentry is only
  downloaded once something has gone wrong. For an error you catch and carry on from, call `reportError()`.

## Timed jobs

Scheduled in `vercel.json`; Vercel sends `CRON_SECRET`. To run one locally:
`curl -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3000/api/cron/<job>`.

| Job | When | What |
|---|---|---|
| `expire-orders` | Daily, 03:00 (every 10 min on Vercel Pro) | Asks Paystack about unconfirmed payments, then cancels unpaid online orders and releases their stock |
| `retry-alerts` | Daily, 09:00 (every 10 min on Vercel Pro) | Sends texts and emails again that failed for a passing reason, up to 4 tries |
| `check-domains` | Daily, 06:00 (hourly on Vercel Pro) | Puts shops' own domains live, or back if they lapse |
| `clean-up` | Nightly | Deletes photos unused for 7 days, only in folders of shops in this database |
| `plans` | Daily | Pro reminders; takes lapsed shops back to Free |
| `booking-reminders` | Daily, 16:00 | Texts customers whose confirmed booking is tomorrow |

## Database

- Supabase Postgres, accessed with Drizzle ORM through the transaction pooler.
- Changing the schema: edit `src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Unit tests (`*.test.ts` under `src/`) |
| `npm run test:isolation` | Proves shops can't reach each other's data (uses the database) |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run db:generate` | Create a migration from schema changes |
| `npm run db:migrate` / `db:seed` / `db:studio` | Apply migrations / demo data / browse DB |

## Deploying

Follow [docs/LAUNCH.md](docs/LAUNCH.md).
