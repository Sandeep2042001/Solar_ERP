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

## 3. What is built so far

| Area | Status |
|---|---|
| Database: all Phase 1 tables, status rules, numbering (PRJ-26-0001, INV/26-27/0001…), audit log, Row Level Security | ✅ |
| Login (email or mobile + password), 30-min idle logout | ✅ |
| 7 roles, configurable permission matrix (V/C/E/A + All/Own/Assigned), multi-role users | ✅ |
| Layout: left sidebar, top bar, global search, notifications, PWA install | ✅ |
| **Leads CRM**: Kanban + list, filters, form with duplicate warning, detail with timeline, status rules, Lost reason, merge duplicates, CSV import/export | ✅ |
| Dashboard (leads, follow-ups; more tiles as modules land) | 🟡 |
| Survey & BOM, Quotation, Projects, Purchase, GRN, Subsidy, Payments, Vendor bills, Closure, Reports, Settings masters | ⏭ next, module by module |

Business rules live in the database too, so they hold no matter which screen changes the data
(e.g. a lead becomes **Won** only through an accepted quotation; leads only move forward; Lost needs a reason;
serial numbers are unique across projects; WCR → SO → net metering order; GRNs are never deleted).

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
