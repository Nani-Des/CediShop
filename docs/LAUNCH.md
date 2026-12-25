# Launching CediShop

Work through this from top to bottom. The examples use `cedishop.online`, the platform's domain. Never put a key in a file that
is committed: keys go in Vercel's settings (live site) or `.env.local` (your computer).

## 1. Accounts

| Service | What for | What you need |
| --- | --- | --- |
| Domain registrar | `cedishop.online` | The domain. You'll change its nameservers in step 5 |
| Vercel | Runs the site | **Pro** plan: the free plan is for non-commercial sites and runs timed jobs only once a day |
| Supabase | Database and logins | A **second project for the live site**, so tests never touch real shops. Check that its plan includes backups and doesn't pause when idle |
| Paystack | Payments | An approved business (live keys need it) |
| Arkesel | SMS | Credit, and an approved sender name |
| Resend | Email | Your domain verified |
| Cloudinary | Photos | The account you have is fine |
| Sentry | Error alerts | A project of type "Next.js" |

## 2. Live database

1. Create the live Supabase project in a region close to your customers.
2. On your computer, put the live `DATABASE_MIGRATION_URL` in the terminal for one command only, then run
   `npm run db:migrate`. Don't run `db:seed`: it creates demo shops.
3. Supabase → Authentication:
   - **URL Configuration**: Site URL `https://app.cedishop.online`; redirect URL `https://app.cedishop.online/**`.
   - **SMTP**: use Resend's SMTP details. Supabase's own email service is only for testing and sends very few per hour.
   - **Sign In / Providers**: keep "Confirm email" on. For Google, add the live project's callback address in Google Cloud.
   - **Multi-Factor**: keep "TOTP (app authenticator)" on. Admins can't log in without it.
   - **Rate Limits**: our server makes the login requests, so all merchants look like one visitor to Supabase. Raise the
     sign-up and sign-in limits; CediShop has its own per person.

## 3. Vercel project

1. Import the GitHub repository. Vercel recognises Next.js; leave the build settings alone.
2. Settings → Functions: choose the region closest to the database.
3. Settings → Environment Variables, for **Production**:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_ROOT_DOMAIN` | `cedishop.online` |
| `DATABASE_URL` | Live project, transaction pooler, port 6543 |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Live project |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary |
| `PAYSTACK_SECRET_KEY` | Start with `sk_test_…` (step 6), then `sk_live_…` |
| `ARKESEL_API_KEY`, `ARKESEL_SENDER_ID` | Arkesel |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend, e.g. `CediShop <orders@cedishop.online>` |
| `CRON_SECRET` | A new long random text. Timed jobs refuse to run without it |
| `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` | For shops' own domains |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry → Project → Client Keys |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Optional: makes error reports point at our code |

Leave out `SUPABASE_SECRET_KEY` and `DATABASE_MIGRATION_URL`: the live site doesn't use them. Values that start with
`NEXT_PUBLIC_` are built into the site and anyone can read them: save those as type **Config** (Vercel refuses them as
Secret, and a Secret can't be turned into Config later: delete it and add it again). Save everything else as **Secret**.
Deploy again after changing a `NEXT_PUBLIC_` value. A production build stops with an error if `NEXT_PUBLIC_ROOT_DOMAIN`
is missing or still `localhost`.

## 4. Deploy

Push to `main`. Vercel builds it and reads the timed jobs from `vercel.json`:

| Job | When (Ghana time) | What |
| --- | --- | --- |
| `expire-orders` | Daily (every 10 minutes on Pro) | Checks unconfirmed payments with Paystack, then cancels unpaid online orders and returns their stock |
| `retry-alerts` | Daily (every 10 minutes on Pro) | Sends texts and emails again that failed |
| `check-domains` | Daily (hourly on Pro) | Checks shops' own domains |
| `clean-up` | 02:30 | Deletes photos nothing uses |
| `plans` | 08:00 | Pro reminders and endings |
| `booking-reminders` | 16:00 | Texts customers booked for tomorrow |

Vercel's free Hobby plan runs each timed job only once a day (times are UTC, which is Ghana time), so `vercel.json`
uses daily times. On Vercel Pro, change them back for quicker retries and payment checks:
`expire-orders` and `retry-alerts` `*/10 * * * *`, `check-domains` `15 * * * *`.

Settings → Cron Jobs lists all six, and each has a Run button.

## 5. Domain

1. Settings → Domains: add `cedishop.online` and `*.cedishop.online`.
2. Point the domain's nameservers to Vercel. The wildcard, which gives every shop its address, only works that way.
3. Moving nameservers also moves your DNS records: add Resend's records again in Vercel.
4. Resend → Domains: add `cedishop.online` and put the records it shows into Vercel → Domains → DNS records. Until
   it shows *Verified*, emails from `orders@cedishop.online` are refused.

## 6. Try it with test money

With the Paystack **test** key, set the webhook in Paystack → Settings → API Keys & Webhooks (test side) to
`https://app.cedishop.online/api/paystack/webhook`. Then, on a phone with mobile data:

- [ ] Sign up, confirm the email, create a shop, add a product with a photo
- [ ] Open the shop's address, order, pay on pickup. The shop gets an SMS and an email, the customer an SMS
- [ ] Connect a payout account, order again, pay online with Paystack's test card
- [ ] In Paystack, check that the payment was split: commission to you, the rest to the shop
- [ ] Refund part of that order with a note (Refunds → Refund money). The customer gets a text, the receipt shows it,
      and within a few minutes the webhook turns it into *Refunded ✓*. In Paystack → Refunds, check whose balance it
      came from (the shop's subaccount or your main account): if it's yours, you are paying merchants' refunds, so
      raise it with Paystack before going live
- [ ] Cancel another paid order: the rest is refunded and the stock comes back
- [ ] Pay for an order, close the tab before returning to the shop. Within 10 minutes it shows as paid
- [ ] Buy Pro, then connect a real domain to the shop
- [ ] Book a service, accept it, check the text
- [ ] Reset a password by email. Log in with Google
- [ ] Vercel → Cron Jobs: run `clean-up`; it answers 200
- [ ] Sentry: open a shop, type `setTimeout(() => { throw new Error("launch test") })` in the browser console. A report
      arrives, without personal details

Payout accounts connected with the test key don't exist on Paystack's live side, so a test shop can't take live
payments later. Suspend test shops in the admin area and start again with a new shop in step 7.

## 7. Go live

1. Put `sk_live_…` in Vercel, set the same webhook address on Paystack's live side, deploy again.
2. Make yourself an admin: sign up on the live site, then on your computer run `npm run admin -- grant you@example.com`
   with the live `DATABASE_URL`. Log in at `admin.cedishop.online` and connect an authenticator app straight away.
3. Place one small real order with Mobile Money, and refund it.
4. In Sentry, turn on email alerts for new problems.

## Before inviting merchants

- **Terms and privacy pages.** CediShop stores customers' names, phone numbers and addresses for its shops. Ghana's Data
  Protection Act asks such businesses to register with the Data Protection Commission. Get advice on both.
- **A support contact** merchants can reach, on the home page.

## If something goes wrong

- **A bad release:** Vercel → Deployments → the last good one → Instant Rollback. It doesn't undo database changes.
- **No texts:** the order page shows why each one failed. Often it's Arkesel credit.
- **Lost authenticator phone:** `npm run admin -- reset-2fa you@example.com`, with the live database address and
  `SUPABASE_SECRET_KEY` set on your computer.
- **A key leaked:** make a new one at that service, put it in Vercel, deploy, then delete the old one.
