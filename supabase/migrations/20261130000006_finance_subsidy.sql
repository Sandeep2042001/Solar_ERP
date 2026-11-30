-- =====================================================================
-- Solar EPC ERP · Phase 1 · 006 Subsidy, loans, instalments, receipts,
-- invoices, vendor bills & payments, notifications
-- Subsidy is credited by the government to the CUSTOMER: never a receivable.
-- =====================================================================

create type public.subsidy_stage as enum
  ('registered','feasibility_approved','installation_uploaded','wcr_submitted',
   'so_issued','net_metering_done','credited','not_applicable','rejected');

create table public.subsidies (
  id                  uuid primary key default gen_random_uuid(),
  project_id          uuid not null unique references public.projects(id),
  scheme              text not null default 'central' check (scheme in ('central','state','both')),
  stage               public.subsidy_stage not null default 'registered',
  stage_changed_at    timestamptz not null default now(),
  application_no      text,
  registration_date   date,
  consumer_number     text,
  feasibility_date    date,
  installation_upload_date date,
  wcr_date            date,
  so_number           text,
  so_date             date,
  net_meter_visit_date date,
  net_meter_number    text,
  net_meter_install_date date,
  expected_amount     numeric(12,2) not null default 0,   -- copied from accepted quote, read-only
  credited_amount     numeric(12,2),
  credited_date       date,
  credit_proof_path   text,
  skip_reason         text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid references public.profiles(id),
  updated_by          uuid references public.profiles(id)
);
select public.attach_std_triggers('subsidies');

-- Stage order: WCR only after commissioning, SO only after WCR, net metering only after SO.
create or replace function public.tg_subsidy_rules()
returns trigger language plpgsql as $$
declare v_comm date;
begin
  if new.expected_amount is distinct from old.expected_amount
     and coalesce(current_setting('app.via_quotation', true), '') <> 'on' then
    raise exception 'Expected subsidy is copied from the accepted quotation and is read-only.';
  end if;
  if new.wcr_date is not null and old.wcr_date is null then
    select commissioning_date into v_comm from public.projects where id = new.project_id;
    if v_comm is null then
      raise exception 'WCR can be recorded only after the project is commissioned.';
    end if;
  end if;
  if new.so_date is not null and new.wcr_date is null then
    raise exception 'Service Order cannot be recorded before the WCR is submitted.';
  end if;
  if new.net_meter_install_date is not null and new.so_date is null then
    raise exception 'Net metering cannot be recorded before the Service Order is issued.';
  end if;
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
  end if;
  return new;
end $$;
create trigger subsidies_rules before update on public.subsidies
  for each row execute function public.tg_subsidy_rules();

-- ---------------------------------------------------------------------
-- Loans
-- ---------------------------------------------------------------------
create table public.loans (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null unique references public.projects(id),
  financier_id     uuid references public.financiers(id),
  loan_type        text,
  status           text not null default 'to_apply'
                     check (status in ('to_apply','applied','documents_pending','sanctioned',
                                       'tranche1_received','fully_disbursed','rejected')),
  status_changed_at timestamptz not null default now(),
  applied_date     date,
  requested_amount numeric(12,2),
  documents_pending text,
  sanction_date    date,
  sanction_amount  numeric(12,2),
  tranche1_date    date,
  tranche1_amount  numeric(12,2),
  tranche1_utr     text,
  tranche2_date    date,
  tranche2_amount  numeric(12,2),
  tranche2_utr     text,
  rejection_reason text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles(id),
  updated_by       uuid references public.profiles(id)
);
select public.attach_std_triggers('loans');

-- ---------------------------------------------------------------------
-- Customer payment schedule (instalments) and receipts
-- ---------------------------------------------------------------------
create table public.instalments (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id),
  description  text not null,
  payer        text not null check (payer in ('customer','bank')),
  trigger      text not null check (trigger in
                 ('on_order','on_milestone','on_loan_sanction','after_wcr_so','fixed_date')),
  milestone_code text,
  amount_due   numeric(12,2) not null check (amount_due > 0),
  due_date     date,
  is_triggered boolean not null default false,
  amount_received numeric(12,2) not null default 0 check (amount_received >= 0),
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  constraint instalments_not_overpaid check (amount_received <= amount_due)
);
create index instalments_project_idx on public.instalments (project_id);
select public.attach_std_triggers('instalments');

-- Status is derived, never stored, so it can never drift from the money.
create or replace view public.instalments_v with (security_invoker = true) as
select i.*,
  (i.amount_due - i.amount_received)::numeric(12,2) as balance,
  case
    when i.amount_received >= i.amount_due then 'paid'
    when i.is_triggered and i.due_date is not null and i.due_date < current_date then 'overdue'
    when i.amount_received > 0 then 'partially_paid'
    when i.is_triggered then 'due'
    else 'not_due'
  end as status
from public.instalments i;

create table public.receipts (
  id           uuid primary key default gen_random_uuid(),
  receipt_no   text not null unique,
  project_id   uuid not null references public.projects(id),
  receipt_date date not null default current_date,
  mode         text not null check (mode in ('cash','upi','cheque','neft_rtgs','bank_disbursement')),
  reference    text,
  amount       numeric(12,2) not null check (amount > 0),
  is_deleted   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id)
);
select public.attach_std_triggers('receipts');

create table public.receipt_allocations (
  id             uuid primary key default gen_random_uuid(),
  receipt_id     uuid not null references public.receipts(id) on delete cascade,
  instalment_id  uuid not null references public.instalments(id),
  amount         numeric(12,2) not null check (amount > 0)
);

-- Keep instalments.amount_received equal to the sum of its allocations.
create or replace function public.tg_alloc_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid := coalesce(new.instalment_id, old.instalment_id);
begin
  update instalments set amount_received =
    (select coalesce(sum(ra.amount), 0) from receipt_allocations ra
       join receipts r on r.id = ra.receipt_id and not r.is_deleted
     where ra.instalment_id = v_id)
  where id = v_id;
  return null;
end $$;
create trigger receipt_allocations_sync after insert or update or delete on public.receipt_allocations
  for each row execute function public.tg_alloc_sync();

-- ---------------------------------------------------------------------
-- Final GST invoice (one per project, lump sum, serials without prices)
-- ---------------------------------------------------------------------
create table public.invoices (
  id                 uuid primary key default gen_random_uuid(),
  invoice_no         text not null unique,     -- INV/26-27/0001
  fy                 int not null,
  project_id         uuid not null unique references public.projects(id),
  invoice_date       date not null default current_date,
  system_description text not null,
  taxable_value      numeric(12,2) not null,
  cgst               numeric(12,2) not null default 0,
  sgst               numeric(12,2) not null default 0,
  igst               numeric(12,2) not null default 0,
  total_value        numeric(12,2) not null,
  item_snapshot      jsonb not null default '[]',   -- [{item, make, qty, serials[]}]
  einvoice_irn       text,
  eway_bill_no       text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles(id),
  updated_by         uuid references public.profiles(id)
);
select public.attach_std_triggers('invoices');

-- ---------------------------------------------------------------------
-- Vendor bills & payments (3-way match)
-- ---------------------------------------------------------------------
create table public.vendor_bills (
  id           uuid primary key default gen_random_uuid(),
  vendor_id    uuid not null references public.vendors(id),
  po_id        uuid not null references public.purchase_orders(id),
  grn_id       uuid references public.grns(id),
  bill_no      text not null,
  bill_date    date not null,
  taxable_amount numeric(12,2) not null,
  gst_amount   numeric(12,2) not null default 0,
  tds_amount   numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null,
  paid_amount  numeric(12,2) not null default 0,
  status       text not null default 'draft'
                 check (status in ('draft','matched','mismatch','approved','partially_paid','paid')),
  mismatch_note text,
  approved_by  uuid references public.profiles(id),
  approved_at  timestamptz,
  is_deleted   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id),
  unique (vendor_id, bill_no)
);
select public.attach_std_triggers('vendor_bills');

create table public.vendor_bill_lines (
  id          uuid primary key default gen_random_uuid(),
  bill_id     uuid not null references public.vendor_bills(id) on delete cascade,
  po_line_id  uuid not null references public.po_lines(id),
  quantity    numeric(12,3) not null check (quantity > 0),
  rate        numeric(12,2) not null
);

create table public.vendor_payments (
  id           uuid primary key default gen_random_uuid(),
  vendor_id    uuid not null references public.vendors(id),
  payment_date date not null default current_date,
  mode         text not null check (mode in ('cash','upi','cheque','neft_rtgs')),
  reference    text,
  amount       numeric(12,2) not null check (amount > 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id)
);
select public.attach_std_triggers('vendor_payments');

create table public.vendor_payment_allocations (
  id          uuid primary key default gen_random_uuid(),
  payment_id  uuid not null references public.vendor_payments(id) on delete cascade,
  bill_id     uuid not null references public.vendor_bills(id),
  amount      numeric(12,2) not null check (amount > 0)
);

-- ---------------------------------------------------------------------
-- Notifications (in-app; WhatsApp / email delivery tracked per row)
-- ---------------------------------------------------------------------
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  event       text not null,
  title       text not null,
  body        text,
  link        text,
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, is_read, created_at desc);

-- Notify a user (callable from triggers / server code).
create or replace function public.notify_user(p_user uuid, p_event text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, event, title, body, link) values (p_user, p_event, p_title, p_body, p_link)
$$;

-- Lead assigned → notify the sales executive.
create or replace function public.tg_lead_assigned_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and new.assigned_to is distinct from auth.uid() then
    perform notify_user(new.assigned_to, 'lead_assigned', 'New lead assigned: ' || new.customer_name,
                        new.city, '/leads/' || new.id);
  end if;
  return new;
end $$;
create trigger leads_assigned_notify after insert or update of assigned_to on public.leads
  for each row execute function public.tg_lead_assigned_notify();
