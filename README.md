# Solar EPC ERP · Phase 1

One web + mobile (PWA) system that runs a solar installation business from the first enquiry to project closure.
Every record hangs off one **Project ID**. The spec PDF (*Solar EPC ERP: Phase 1 Specification for Development*) is the source of truth.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage)

---

## 1. Run the app on your Mac

```bash
npm install
npm run dev
```

Open http://localhost:3000. Until Supabase is connected you will see a **Connect Supabase** page. That is expected.

---

## 2. Connect your Supabase (one time)

### Step A: Create the Supabase project
1. Go to https://supabase.com and sign in.
2. **New project** → name it `solar-erp`, choose a strong **database password** (save it somewhere safe),
   region **Mumbai (ap-south-1)**.
3. Wait 1–2 minutes until the project is ready.

### Step B: Put the keys in `.env.local`
1. In the project folder, copy the example file:
   ```bash
   cp .env.example .env.local
   ```
2. In Supabase open **Project Settings → API Keys** (or the **Connect** button at the top) and copy:
   | Supabase shows | Put it in `.env.local` as |
   |---|---|
   | Project URL | `NEXT_PUBLIC_SUPABASE_URL` |
   | Publishable key (`sb_publishable_…`) or legacy **anon** key | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
   | Secret key (`sb_secret_…`) or legacy **service_role** key | `SUPABASE_SERVICE_ROLE_KEY` |
3. Save the file. **Never** share the secret key or commit `.env.local` (it is already in `.gitignore`).

### Step C: Create all the tables (run the migrations)
The whole database (tables, rules, permissions, starting masters) is in `supabase/migrations/`.

```bash
npx supabase login
```
```bash
npx supabase link --project-ref YOUR_PROJECT_REF
```
(`YOUR_PROJECT_REF` is the part of the Project URL before `.supabase.co`. It asks for the database password from Step A.)
```bash
npx supabase db push
```

That creates every table in your Supabase project. Check it in Supabase → **Table Editor**.

> No CLI? You can also open Supabase → **SQL Editor** and run each file in `supabase/migrations/` in order (001 → 010).

### Step D: Turn off public sign-ups
Supabase → **Authentication → Sign In / Providers → Email**: keep Email enabled, and turn **off** "Allow new users to sign up".
Staff accounts are created by the Owner inside the app (Users page).

### Step E: Create the Owner login
Supabase → **Authentication → Users → Add user → Create new user** (tick *Auto confirm*).
**The first user ever created automatically becomes Owner / Admin.** Then restart the app:

```bash
npm run dev
```

Sign in at http://localhost:3000 with that email and password. Add the rest of the team from **Users** in the sidebar.

---

## 3. What is built (Phase 1)

| Module | Screens |
|---|---|
| Leads CRM | Kanban + list, filters, form with duplicate warning, detail + timeline, merge, CSV import/export |
| Survey & BOM | Schedule from lead, mobile survey (GPS, photos, signature, offline draft), BOM from templates |
| Quotation | Builder with GST + central/state subsidy, discount approval, R1/R2 revisions, PDF, WhatsApp, convert to order |
| Projects | Cards/table, delayed flag, tabs: overview, milestones (order + proof photos), materials, subsidy, payments, documents, costs, activity, P&L, closure |
| Purchase | Requisition from BOM, RFQ comparison (lowest landed cost), POs with Owner approval above limit, PO PDF, vendors (GSTIN checksum) |
| Site material | GRN on mobile with challan photo, serial numbers (barcode scan / paste), reversal, serial search, leftovers |
| Subsidy & DISCOM | Stage tracker WCR → SO → net metering → credited, stuck filter, pending credit list, document checklist |
| Payments & loans | Schedule, receipts (PDF), partial payments, loan with 2 tranches, final GST invoice with serials (PDF), ageing |
| Vendor bills | 3-way match, Owner approval of mismatches, payments, vendor ageing |
| Dashboard / reports | Owner tiles, 22 reports with Excel (CSV) export and print-to-PDF |
| Settings | Users, roles & permission matrix, company profile, limits, items, BOM templates, subsidy rules, DISCOMs, templates |
| Notifications | In-app; daily 9 AM follow-up digest and weekly stuck digest (pg_cron) |

Business rules are enforced in the database too. Run the acceptance tests (spec section 17) any time; they roll back:

```bash
psql "$DATABASE_URL" -f supabase/tests/acceptance.sql
```

Mock data for testing: `node --env-file=.env.local scripts/seed-mock.mjs` (users `sales1@padmanaabh.test` etc., password in `MOCK_USER_PASSWORD`).

Not yet: OTP login and WhatsApp/email sending (need the provider details), Tally XML export, Hindi labels file.

---

## 4. Project layout

```
src/
  app/
    (app)/            signed-in pages (sidebar layout)
      leads/          Leads CRM
      settings/       Users, Roles & permissions
    login/  setup/    public pages
  components/         UI kit (buttons, status pills, tiles) and layout
  i18n/en.ts          all UI labels (add hi.ts later for Hindi)
  lib/                auth + permissions, formatting (₹ lakh, DD MMM YYYY), Supabase clients
  proxy.ts            session refresh + sign-in redirect
supabase/
  migrations/         database schema, rules, RLS, starting masters
```

### Useful commands
```bash
npm run dev      # start locally
npm run build    # production build check
npm run lint
```

### Local Supabase (optional, needs Docker)
```bash
npx supabase start
```
It prints a local URL and keys. Put those in `.env.local` to work fully offline.

---

## 5. Still to confirm with the client
- Discount approval limit (default 5%) and PO approval limit (default ₹2,00,000). Editable in `app_settings`.
- WhatsApp Business API provider and access details.
- GST rates on the final invoice (with the client's CA).
- Rajasthan state subsidy rule (seeded as ₹0; central PM Surya Ghar slabs are seeded: verify before go-live).

<!-- 
Role	Email	Mobile
Sales Executive (Amit Verma)	sales1@padmanaabh.test	9876500001
Sales Executive (Neha Sharma)	sales2@padmanaabh.test	9876500002
Survey Engineer (Rohit Meena)	survey@padmanaabh.test	9876500003
Project Manager (Vikas Choudhary)	pm@padmanaabh.test	9876500004
Purchase (Pooja Jain)	purchase@padmanaabh.test	9876500005
Accounts (Suresh Agarwal)	accounts@padmanaabh.test	9876500006
Liaison / Subsidy (Kavita Saini)	liaison@padmanaabh.test	9876500007
Purchase + Accounts (Manoj Gupta)	purchase.accounts@padmanaabh.test	9876500008 -->