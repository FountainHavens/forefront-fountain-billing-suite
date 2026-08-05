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
   - Run `supabase/migrations/0001_init.sql` against it (SQL editor, or `supabase db push` if you're using the CLI). This creates `profiles`, `documents`, and RLS policies (staff can insert-only their own documents; only admins can read the log; nothing can update or delete a document row through the normal client).
   - Create staff/admin accounts manually in Supabase Studio (Authentication -> Users), then insert a matching row into `profiles` with their `role` (`staff` or `admin`) and `full_name`. There is no public signup or in-app invite flow by design.

3. **Environment variables**

   Copy `.env.local.example` to `.env.local` and fill in your Supabase URL/keys, Resend API key, recipient lists, and per-currency alert thresholds (`THRESHOLD_NGN`, `THRESHOLD_USD`).

4. **PDF generator + brand assets**

   Drop your existing `generator2.js` into `/lib` and update `lib/generator2.ts`'s `generateDocumentPdf()` to call it (that file documents the field shape the `/generate` form currently builds and sends). Add brand assets (logos, fonts, signature images) to `/public`.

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
| `/generate` | Staff | Generate + download an invoice/receipt; logs a row on success |
| `/admin` | Admin only | Filterable document log + CSV export |
| `/api/documents` | Staff (session) | Inserts a log row; fires an instant Resend alert if over threshold |
| `/api/cron/daily-digest` | Vercel Cron only (`CRON_SECRET`) | Emails the day's summary via Resend |
