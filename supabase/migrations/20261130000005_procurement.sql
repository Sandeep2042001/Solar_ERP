-- =====================================================================
-- Solar EPC ERP · Phase 1 · 005 Vendors, PR, RFQ, PO, GRN, serials, leftovers
-- No warehouse: every purchase belongs to a project and ships to its site.
-- =====================================================================

create table public.vendors (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  gstin           text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  pan             text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  contact_person  text,
  mobile          text check (mobile is null or mobile ~ '^[6-9][0-9]{9}$'),
  email           text,
  billing_address text,
  state_code      text references public.states(code),
  bank_name       text,
  bank_account    text,
  bank_ifsc       text,
  payment_terms_days int not null default 0,
  categories      text[] not null default '{}',
  is_almm_dcr     boolean not null default false,
  rating          int check (rating is null or rating between 1 and 5),
  is_active       boolean not null default true,
  is_deleted      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references public.profiles(id),
  updated_by      uuid references public.profiles(id)
);
select public.attach_std_triggers('vendors');

-- ---------------------------------------------------------------------
-- Purchase requisition
-- ---------------------------------------------------------------------
create table public.purchase_requisitions (
  id          uuid primary key default gen_random_uuid(),
  pr_no       text not null unique,
  project_id  uuid not null references public.projects(id),
  status      text not null default 'draft'
                check (status in ('draft','submitted','rfq_sent','po_partial','po_created','cancelled')),
  submitted_at timestamptz,
  is_deleted  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id),
  updated_by  uuid references public.profiles(id)
);
select public.attach_std_triggers('purchase_requisitions');

create table public.pr_lines (
  id          uuid primary key default gen_random_uuid(),
  pr_id       uuid not null references public.purchase_requisitions(id) on delete cascade,
  item_id     uuid not null references public.items(id),
  bom_qty     numeric(12,3) not null default 0,
  leftover_qty numeric(12,3) not null default 0,
  quantity    numeric(12,3) not null check (quantity > 0),
  over_bom_approved_by uuid references public.profiles(id)
);

-- ---------------------------------------------------------------------
-- RFQ
-- ---------------------------------------------------------------------
create table public.rfqs (
  id          uuid primary key default gen_random_uuid(),
  pr_id       uuid not null references public.purchase_requisitions(id),
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);

create table public.rfq_quotes (
  id            uuid primary key default gen_random_uuid(),
  rfq_id        uuid not null references public.rfqs(id) on delete cascade,
  vendor_id     uuid not null references public.vendors(id),
  pr_line_id    uuid not null references public.pr_lines(id),
  rate          numeric(12,2) not null check (rate >= 0),
  gst_rate      numeric(5,2) not null default 0,
  freight       numeric(12,2) not null default 0,
  delivery_days int,
  landed_cost   numeric(12,2) generated always as (round(rate * (1 + gst_rate / 100) + freight, 2)) stored,
  is_selected   boolean not null default false,
  unique (rfq_id, vendor_id, pr_line_id)
);

-- ---------------------------------------------------------------------
-- Purchase order
-- ---------------------------------------------------------------------
create table public.purchase_orders (
  id            uuid primary key default gen_random_uuid(),
  po_no         text not null unique,
  vendor_id     uuid not null references public.vendors(id),
  project_id    uuid not null references public.projects(id),
  pr_id         uuid references public.purchase_requisitions(id),
  ship_to       text not null,
  po_date       date not null default current_date,
  delivery_date date,
  terms         text,
  subtotal      numeric(12,2) not null default 0,
  tax_total     numeric(12,2) not null default 0,
  grand_total   numeric(12,2) not null default 0,
  status        text not null default 'draft'
                  check (status in ('draft','pending_approval','approved','sent','partially_received',
                                    'received','closed','cancelled')),
  approved_by   uuid references public.profiles(id),
  approved_at   timestamptz,
  cancel_reason text,
  is_deleted    boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);
create index purchase_orders_project_idx on public.purchase_orders (project_id);
select public.attach_std_triggers('purchase_orders');

create table public.po_lines (
  id          uuid primary key default gen_random_uuid(),
  po_id       uuid not null references public.purchase_orders(id) on delete cascade,
  item_id     uuid not null references public.items(id),
  pr_line_id  uuid references public.pr_lines(id),
  quantity    numeric(12,3) not null check (quantity > 0),
  rate        numeric(12,2) not null check (rate >= 0),
  gst_rate    numeric(5,2) not null default 0,
  amount      numeric(12,2) generated always as (round(quantity * rate, 2)) stored
);

-- ---------------------------------------------------------------------
-- GRN at site (never deleted; corrections are reversal entries)
-- ---------------------------------------------------------------------
create table public.grns (
  id              uuid primary key default gen_random_uuid(),
  grn_no          text not null unique,
  po_id           uuid not null references public.purchase_orders(id),
  project_id      uuid not null references public.projects(id),
  received_by     uuid not null references public.profiles(id),
  received_date   date not null default current_date,
  challan_no      text,
  challan_date    date,
  challan_photo_path text,
  is_reversal     boolean not null default false,
  reverses_grn_id uuid references public.grns(id),
  reversal_reason text,
  reversal_approved_by uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references public.profiles(id),
  updated_by      uuid references public.profiles(id),
  constraint grn_reversal_reason check (not is_reversal or nullif(btrim(reversal_reason), '') is not null)
);
create index grns_project_idx on public.grns (project_id);
select public.attach_std_triggers('grns');

create table public.grn_lines (
  id          uuid primary key default gen_random_uuid(),
  grn_id      uuid not null references public.grns(id),
  po_line_id  uuid not null references public.po_lines(id),
  item_id     uuid not null references public.items(id),
  quantity    numeric(12,3) not null check (quantity <> 0)   -- negative on reversal
);

create or replace function public.tg_no_delete()
returns trigger language plpgsql as $$
begin
  raise exception '% records are never deleted. Use a reversal entry instead.', tg_table_name;
end $$;
create trigger grns_no_delete before delete on public.grns for each row execute function public.tg_no_delete();
create trigger grn_lines_no_delete before delete on public.grn_lines for each row execute function public.tg_no_delete();

-- A serial number can belong to only one project (unique across the system).
create table public.serial_numbers (
  id          uuid primary key default gen_random_uuid(),
  serial      text not null,
  item_id     uuid not null references public.items(id),
  grn_line_id uuid not null references public.grn_lines(id),
  project_id  uuid not null references public.projects(id),
  customer_id uuid references public.customers(id),
  created_at  timestamptz not null default now(),
  constraint serial_numbers_unique unique (serial)
);

create table public.leftovers (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects(id),
  item_id          uuid not null references public.items(id),
  quantity         numeric(12,3) not null check (quantity > 0),
  action           text check (action is null or action in ('moved_to_project','returned_to_vendor')),
  target_project_id uuid references public.projects(id),
  approved_by      uuid references public.profiles(id),
  debit_note_ref   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles(id),
  updated_by       uuid references public.profiles(id)
);
select public.attach_std_triggers('leftovers');
