-- =====================================================================
-- Solar EPC ERP · Phase 1 · 004 Quotations, Projects, Milestones
-- =====================================================================

create type public.quote_status as enum
  ('draft','pending_approval','sent','accepted','rejected','expired','revised');

create table public.quotations (
  id                uuid primary key default gen_random_uuid(),
  quote_no          text not null,            -- QT-26-0004 (same across revisions)
  version           int  not null default 1,  -- R1, R2 ...
  lead_id           uuid not null references public.leads(id),
  bom_id            uuid references public.boms(id),
  salesperson_id    uuid not null references public.profiles(id),
  quote_date        date not null default current_date,
  valid_until       date not null default (current_date + 15),
  site_address      text,
  kwp               numeric(8,2) not null check (kwp > 0),
  system_type       text not null check (system_type in ('on_grid','hybrid','off_grid')),
  package_pricing   boolean not null default false,
  place_of_supply   text references public.states(code),
  subtotal          numeric(12,2) not null default 0,
  discount_type     text check (discount_type is null or discount_type in ('amount','percent')),
  discount_value    numeric(12,2) not null default 0 check (discount_value >= 0),
  discount_amount   numeric(12,2) not null default 0 check (discount_amount >= 0),
  cgst              numeric(12,2) not null default 0,
  sgst              numeric(12,2) not null default 0,
  igst              numeric(12,2) not null default 0,
  grand_total       numeric(12,2) not null default 0,
  central_subsidy   numeric(12,2) not null default 0,
  state_subsidy     numeric(12,2) not null default 0,
  total_subsidy     numeric(12,2) generated always as (central_subsidy + state_subsidy) stored,
  net_customer_cost numeric(12,2) generated always as (grand_total - central_subsidy - state_subsidy) stored,
  annual_generation_kwh numeric(12,2),
  annual_savings    numeric(12,2),
  payback_years     numeric(6,2),
  terms             text,
  warranty_summary  text,
  status            public.quote_status not null default 'draft',
  approved_by       uuid references public.profiles(id),
  approved_at       timestamptz,
  sent_at           timestamptz,
  accepted_at       timestamptz,
  rejected_reason   text,
  is_deleted        boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles(id),
  updated_by        uuid references public.profiles(id),
  unique (quote_no, version),
  constraint quotations_net_cost_non_negative check (grand_total - central_subsidy - state_subsidy >= 0)
);
create index quotations_lead_idx on public.quotations (lead_id);
create index quotations_status_idx on public.quotations (status);
select public.attach_std_triggers('quotations');

create table public.quote_lines (
  id           uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  item_id      uuid references public.items(id),
  description  text not null,
  make         text,
  quantity     numeric(12,3) not null check (quantity > 0),
  unit         text not null,
  rate         numeric(12,2) not null check (rate >= 0),
  gst_rate     numeric(5,2) not null default 0,
  amount       numeric(12,2) generated always as (round(quantity * rate, 2)) stored,
  sort_order   int not null default 0
);
create index quote_lines_q_idx on public.quote_lines (quotation_id);

create table public.quote_instalments (
  id           uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  name         text not null,
  payer        text not null check (payer in ('customer','bank')),
  mode         text not null check (mode in ('amount','percent')),
  value        numeric(12,2) not null check (value > 0),
  amount       numeric(12,2) not null check (amount > 0),
  trigger      text not null check (trigger in
                 ('on_order','on_milestone','on_loan_sanction','after_wcr_so','fixed_date')),
  milestone_code text,
  fixed_date   date,
  sort_order   int not null default 0
);

-- Locked quotes (accepted / revised / expired / rejected) are read-only.
create or replace function public.tg_quote_lock()
returns trigger language plpgsql as $$
begin
  if old.status in ('accepted','revised') and coalesce(current_setting('app.via_quotation', true), '') <> 'on' then
    raise exception 'Quotation % R% is locked and cannot be edited.', old.quote_no, old.version;
  end if;
  return new;
end $$;
create trigger quotations_lock before update on public.quotations
  for each row execute function public.tg_quote_lock();

-- ---------------------------------------------------------------------
-- Projects
-- ---------------------------------------------------------------------
create type public.project_status as enum
  ('not_started','in_progress','on_hold','commissioned','closed','cancelled');

create table public.projects (
  id                 uuid primary key default gen_random_uuid(),
  project_code       text not null unique,                -- PRJ-26-0001
  customer_id        uuid not null references public.customers(id),
  lead_id            uuid not null references public.leads(id),
  quotation_id       uuid not null unique references public.quotations(id),
  kwp                numeric(8,2) not null,
  system_type        text not null,
  payment_mode       text not null check (payment_mode in ('self_funded','bank_loan','loan_margin')),
  manager_id         uuid references public.profiles(id),
  site_address       text,
  state_code         text references public.states(code),
  district           text,
  contract_value     numeric(12,2) not null default 0,
  target_install_date date,
  commissioning_date date,
  closed_date        date,
  status             public.project_status not null default 'not_started',
  hold_reason        text,
  cancel_reason      text,
  closure_requested_at timestamptz,
  closure_requested_by uuid references public.profiles(id),
  closed_by          uuid references public.profiles(id),
  is_deleted         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles(id),
  updated_by         uuid references public.profiles(id)
);
create index projects_status_idx on public.projects (status);
create index projects_manager_idx on public.projects (manager_id);
select public.attach_std_triggers('projects');

create table public.project_milestones (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  sequence      int not null,
  code          text not null,
  name          text not null,
  status        text not null default 'pending' check (status in ('pending','in_progress','done')),
  planned_date  date,
  actual_date   date,
  done_by       uuid references public.profiles(id),
  remarks       text,
  override_reason text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id),
  unique (project_id, sequence)
);
create trigger project_milestones_audit after insert or update or delete on public.project_milestones
  for each row execute function public.tg_audit();

create table public.milestone_photos (
  id           uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references public.project_milestones(id) on delete cascade,
  file_path    text not null,
  created_at   timestamptz not null default now(),
  created_by   uuid references public.profiles(id) default auth.uid()
);

create table public.project_documents (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  doc_type    text not null,     -- aadhaar, electricity_bill, property_proof, bank_passbook,
                                 -- site_photos, wcr, service_order, net_meter_photo, other
  file_path   text not null,
  is_verified boolean not null default false,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);

create table public.project_costs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id),
  category    text not null check (category in ('labour','transport','liaisoning','other')),
  amount      numeric(12,2) not null check (amount > 0),
  cost_date   date not null default current_date,
  note        text,
  is_deleted  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id),
  updated_by  uuid references public.profiles(id)
);
select public.attach_std_triggers('project_costs');
