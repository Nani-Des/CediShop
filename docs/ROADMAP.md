# CediShop — Build Roadmap

One codebase serves every shop. A shop is a row in `tenants`; the request's
hostname decides which shop renders. Shops never see each other.

Modules are built in order: each one depends only on those before it.

| # | Module | What it delivers | Status |
|---|--------|------------------|--------|
| 1 | **Foundation & tenant routing** | Next.js app, database schema, `proxy.ts` host → tenant routing, themed storefront shell, demo seed data | ✅ Done |
| 2 | **Auth & merchant onboarding** | Merchant sign-up/login via **Supabase Auth** (email confirmation, password reset), "create your shop" wizard with live preview, shop settings, multi-shop switcher, owner/staff roles | ✅ Done |
| 3 | **Merchant dashboard: catalogue** | Products & categories CRUD, stock, image upload (Cloudinary), logo upload | ✅ Done |
| 4 | **Storefront & theming engine** | 2–3 templates, section-based theme editor, product pages, search, categories, SEO & per-shop metadata | ✅ Done |
| 5 | **Cart, checkout & orders** | Cart, guest checkout, delivery/pickup options, order creation with per-shop order numbers | ✅ Done |
| 6 | **Payments (Paystack)** | Merchant payout setup → Paystack subaccount, split payments (MoMo + card), webhooks, platform commission | ✅ Done |
| 7 | **Order management & notifications** | Order status workflow in dashboard, SMS (Arkesel/mNotify/Hubtel) + email (Resend) alerts | ✅ Done |
| 8 | **Services & bookings** | Service products with time slots / booking requests (barbers, tutors, photographers) | ✅ Done |
| 9 | **Custom domains** | Merchants connect `theirshop.com` via Vercel Domains API, verification UI | ✅ Done |
| 10 | **Super admin & plans** | `admin.cedishop.online`: suspend shops, give plans, platform metrics; paying for Pro; staff invites | ✅ Done |
| 11 | **Growth features** | Discount codes, delivery areas with their own price, WhatsApp ordering and sharing, Sales page | ✅ Done |
| 12 | **Hardening & launch** | Shop-separation test, limits, Sentry, timed jobs, two-step admin login, message retries, booking reminders, [launch guide](LAUNCH.md) | ✅ Done |
| 13 | **Product options** | Sizes and colours, each with its own price and stock | ⏳ Next |

## Deferred from Module 2

- Phone/SMS one-time-code login → after Module 7, once SMS is proven (Supabase "Send SMS" hook → Arkesel)
- Custom SMTP (Resend) for auth emails → step 2 of [LAUNCH.md](LAUNCH.md)
- ~~Logo upload → Module 3~~ ✅
- ~~Inviting staff members → Module 10~~ ✅

## Deferred from Module 3

- ~~Deleting photos from Cloudinary when a product/photo is removed → Module 12~~ ✅
- ~~Category filter on the storefront → Module 4~~ ✅
- Product variants (size/colour) → Module 13

## Deferred from Module 4

- Live (unsaved) preview in the Design page — the preview updates on save for now
- More templates / section types (testimonials, image gallery, opening hours) → as shops ask
- Platform marketing site and its SEO → before launch

## Deferred from Module 5

- Changing order status (confirm, ready, completed, cancel + restock) and
  customer/merchant alerts → Module 7. Orders are created as "New" and
  paid on pickup/delivery until Paystack lands in Module 6.
- ~~Delivery zones → Module 11~~ ✅
- ~~Rate limiting checkout → Module 12~~ ✅
- Customer accounts / order history → only if shops ask (guest checkout by phone)

## Deferred from Module 6

- ~~Refunds (Paystack refund API from the order page) → Module 7, with order status changes~~ ✅
- ~~Partial refunds with a note, refund webhooks, paid-twice refunds, checking missed payments with Paystack~~ ✅ (with Module 12)
- Telling the merchant by SMS/email when Paystack fails a refund (now: order history, the order page and Sentry)
- ~~Scheduling `/api/cron/expire-orders` → Module 12~~ ✅
- ~~Plan upgrades (Free → Pro, 5% → 2%) → Module 10~~ ✅
- Payout history / settlement reports in the dashboard → if shops ask
- A real run against Paystack **test mode** once keys exist (built and tested against a local stand-in API)

## Deferred from Module 7

- ~~Retrying failed SMS/email → Module 12~~ ✅
- Customer email copies of updates → if shops ask (customers rarely give an email)
- Merchant settings to turn individual alerts on/off, and SMS cost tracking per shop → if shops ask
- Phone OTP login → see Module 2 above
- A real run with Arkesel and Resend keys (built and tested against local stand-ins)

## Deferred from Module 8

- Moving a booking to another time (for now: cancel and book again)
- ~~Reminder SMS the day before → Module 12~~ ✅
- Customers cancelling their own booking → they contact the shop for now
- Separate calendars per staff member, and deposits → if shops ask
- ~~Rate limiting booking requests → Module 12~~ ✅

## Deferred from Module 9

- ~~What happens to a connected domain when a shop drops from Pro to Free → Module 10~~ ✅
- ~~Scheduling `/api/cron/check-domains` → Module 12~~ ✅
- Telling the merchant by SMS/email when their domain goes live or stops working
  (for now Settings shows it) → if shops ask
- Buying a domain through CediShop → if shops ask
- A real run against Vercel (built and tested against a local stand-in)

## Deferred from Module 10

- ~~Scheduling `/api/cron/plans` → Module 12~~ ✅
- ~~Two-step login for admins, and rate limiting of admin logins → Module 12~~ ✅
- Google sign-in on the admin site (password only for now)
- Helpers beyond the Free limit keep their access when Pro ends; the owner just can't add more
- Charging for renewals automatically → if merchants ask (Mobile Money has to be approved each time anyway)
- Refunding a Pro payment: do it in the Paystack dashboard, then change the plan in the admin area
- Deleting shops and viewing the dashboard as a merchant → if support needs it

## Deferred from Module 11

- ~~Limiting how fast someone can guess discount codes → Module 12~~ ✅
- Free delivery above an amount, and codes for certain products only → if shops ask
- Editing a code (for now: delete it and create it again; that also resets its uses)
- Visitor numbers: the Sales page counts orders, not visits → if shops ask

## Deferred from Module 12

- Deploying: the owner does it, with [LAUNCH.md](LAUNCH.md)
- Real runs with Paystack, Arkesel, Resend, Vercel and Sentry (tested against local stand-ins) → steps 6 and 7 there
- Terms and privacy pages, and a fuller marketing site → before inviting merchants
- Two-step login for merchants → if they ask
- A strict script policy (CSP with nonces): it would stop pages being served from cache, so shops would get slower

## Key conventions

- **Every business table has `tenant_id`.** Every query in `src/db/queries/*`
  takes a `tenantId` argument — never query a tenant table without it.
- **Money is stored as integers in pesewas** (`price_minor = 1250` → GH₵ 12.50).
- **Customisation is configuration, not code.** If a shop asks for something
  custom, build it as a theme option every shop can use.
- **Slugs never contain dots**, so `/s/[site]` can tell a slug (`kofibakes`)
  from a custom domain (`kofibakes.com`).
