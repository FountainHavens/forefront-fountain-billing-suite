# Forefront and Fountain Havens Billing Suite

Staff-only Next.js app for generating invoices/receipts for Forefront
Development Ltd and Fountain Havens Ltd, with an append-only audit log,
admin dashboard, and email alerts. Replaces the standalone prototype kept
for reference at `legacy/index.html`.

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS
- Supabase (Postgres + Auth + RLS)
- Resend (transactional email)
- Vercel Cron (daily digest)

## Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Supabase project**

   - Create a project at supabase.com.
   - Run every file in `supabase/migrations/` against it, in order (SQL editor, or `supabase db push --db-url <session-pooler connection string>` if you're using the CLI). This creates `profiles`, `documents`, `bank_accounts`, RLS policies, and the `invoice_paid_total()` function (see below).
   - Create your first admin account: an Auth user (Authentication -> Users) plus a matching `profiles` row with `role = 'admin'`. After that, further staff/admin accounts can be created from the app itself at `/admin/team`.

3. **Environment variables**

   Copy `.env.local.example` to `.env.local` and fill in your Supabase URL/keys, Resend API key, recipient lists, and per-currency alert thresholds (one `THRESHOLD_<CODE>` env var per currency you want an instant alert for -- unset currencies simply never trigger one).

4. **PDF generator + brand assets**

   `lib/generator2.js` (the real PDF generator, plain CommonJS) and its 9 assets in `public/generator-assets/` are already in place, extracted from the source prototype. To pick up a newer version of the generator, replace `lib/generator2.js` and update `lib/generator2.d.ts` if the data shape changed.

5. **Run locally**

   ```bash
   npm run dev
   ```

   Open http://localhost:3000 — you'll be redirected to `/login`.

## Deploying

- Deploy to Vercel; add all `.env.local` variables as project environment variables, including `CRON_SECRET` (Vercel automatically sends it as `Authorization: Bearer $CRON_SECRET` on cron-triggered requests, matching the check in `app/api/cron/daily-digest/route.ts`).
- `vercel.json` schedules the daily digest at `0 17 * * *` UTC — 6PM Africa/Lagos (fixed UTC+1, no DST).

## Key routes

| Route | Access | Purpose |
|---|---|---|
| `/login` | Public | Staff email/password sign-in |
| `/` | Staff / Admin | Role-scoped dashboard -- staff see only their own recent documents and outstanding invoices; admins see totals and activity across everyone |
| `/generate` | Staff | Generate + download an invoice/receipt; logs a row on success |
| `/admin` | Admin only | Filterable document log + CSV export |
| `/admin/team` | Admin only | Create/manage staff accounts, change roles, deactivate/reactivate |
| `/admin/settings` | Admin only | Manage per-company bank accounts used in `/generate` |
| `/api/documents` | Staff (session) | Inserts a log row; fires an instant Resend alert if over threshold |
| `/api/admin/staff` | Admin only | Backs `/admin/team` (create/setRole/setBanned) |
| `/api/cron/daily-digest` | Vercel Cron only (`CRON_SECRET`) | Emails the day's summary via Resend |

## Outstanding invoices

A receipt reduces an invoice's balance when its "Invoice reference no." field
matches the invoice's number (same company). Since `documents.number` isn't
enforced unique, two invoices accidentally raised with the same number will
both show the combined receipts applied to each -- a known limitation of
matching by number rather than a foreign key to a specific invoice row.

Staff RLS only allows reading their own document rows, so a colleague's
receipt against your invoice would otherwise be invisible to your own
balance math. `invoice_paid_total(company, invoice_ref)` (see the migrations)
is a `security definer` function that returns just a sum for a given
invoice -- never raw rows -- so any staff member gets the correct paid
total on invoices they raised, without gaining general read access to
other staff's documents.
