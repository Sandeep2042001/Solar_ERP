-- =====================================================================
-- Solar EPC ERP · 016 After-sales, inventory, attendance, quote formats,
-- calculator widget, extra settings (features from the SolarFlow reference)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Settings and small column additions
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value, description) values
  ('default_price_per_kw', '55000', 'Default price per kW (₹) for quick per-kW quotations'),
  ('amc_reminder_days', '15', 'Remind this many days before an AMC visit / renewal'),
  ('collections_target_month', '1000000', 'Monthly collections target (₹) for the Collections vs Target report'),
  ('warranty_terms', '"Panels: 25 years performance warranty and 12 years product warranty as per manufacturer. Inverter: as per manufacturer (5–10 years). Workmanship and installation: 5 years from commissioning. Warranty does not cover damage from natural calamities, tampering or unauthorised repairs."', 'Printed on every Warranty Certificate')
on conflict (key) do nothing;

alter table public.leads add column if not exists whatsapp_consent boolean not null default false;
alter table public.items add column if not exists product_warranty_years numeric(4,1);
alter table public.items add column if not exists performance_warranty_years numeric(4,1);
alter table public.items add column if not exists reorder_level numeric(12,3) not null default 0;
alter table public.quotations add column if not exists format text not null default 'pm_surya_ghar'
  check (format in ('pm_surya_ghar','residential_no_subsidy','ci_boq','per_kw','proforma','hindi','two_option','off_grid','hybrid','epc_turnkey'));
alter table public.company_profile add column if not exists widget_key uuid not null default gen_random_uuid();
alter table public.company_profile add column if not exists stamp_path text;
alter table public.company_profile add column if not exists signature_path text;

update public.items set product_warranty_years = 12, performance_warranty_years = 25 where category = 'panel' and product_warranty_years is null;
update public.items set product_warranty_years = 7 where category = 'inverter' and product_warranty_years is null;

-- Pictures that quotations can carry (site photos, structure per roof type, stamp, signature).
create table public.quotation_assets (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('photo','structure','product','stamp','signature','background','other')),
  roof_type   text,
  file_path   text not null,
  caption     text,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);

-- ---------------------------------------------------------------------
-- After-sales: service tickets, AMC contracts + visits, warranty claims
-- ---------------------------------------------------------------------
create table public.service_tickets (
  id            uuid primary key default gen_random_uuid(),
  ticket_no     text not null unique,                 -- TCK-26-0001
  project_id    uuid not null references public.projects(id),
  issue_type    text not null check (issue_type in ('inverter_fault','panel_output_low','physical_damage','net_meter_issue','other')),
  description   text not null,
  status        text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  priority      text not null default 'normal' check (priority in ('low','normal','high')),
  reported_on   date not null default current_date,
  technician_id uuid references public.profiles(id),
  visit_date    date,
  resolution    text,
  resolved_on   date,
  under_warranty boolean,
  photo_path    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);
create index service_tickets_project_idx on public.service_tickets (project_id);
select public.attach_std_triggers('service_tickets');

create table public.amc_contracts (
  id            uuid primary key default gen_random_uuid(),
  contract_no   text not null unique,                 -- AMC-26-0001
  project_id    uuid not null references public.projects(id),
  start_date    date not null,
  end_date      date not null,
  visits_per_year int not null default 2 check (visits_per_year between 0 and 12),
  amount        numeric(12,2) not null default 0,
  status        text not null default 'active' check (status in ('active','expired','cancelled')),
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id),
  check (end_date > start_date)
);
select public.attach_std_triggers('amc_contracts');

create table public.amc_visits (
  id            uuid primary key default gen_random_uuid(),
  contract_id   uuid not null references public.amc_contracts(id) on delete cascade,
  planned_date  date not null,
  done_date     date,
  technician_id uuid references public.profiles(id),
  notes         text,
  created_at    timestamptz not null default now()
);

-- Planned visits are spread evenly over the contract.
create or replace function public.tg_amc_visits()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int; i int; span int;
begin
  n := greatest(1, ceil(new.visits_per_year * (new.end_date - new.start_date) / 365.0))::int;
  if new.visits_per_year = 0 then return new; end if;
  span := new.end_date - new.start_date;
  for i in 1..n loop
    insert into amc_visits (contract_id, planned_date) values (new.id, new.start_date + (span * i / (n + 1)));
  end loop;
  return new;
end $$;
create trigger amc_contracts_visits after insert on public.amc_contracts
  for each row execute function public.tg_amc_visits();

create table public.warranty_claims (
  id            uuid primary key default gen_random_uuid(),
  claim_no      text not null unique,                 -- WCL-26-0001
  project_id    uuid not null references public.projects(id),
  ticket_id     uuid references public.service_tickets(id),
  item_id       uuid references public.items(id),
  serial        text,
  claim_date    date not null default current_date,
  status        text not null default 'submitted' check (status in ('submitted','approved','replaced','rejected','closed')),
  brand_ref     text,                                 -- manufacturer's claim / RMA number
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles(id),
  updated_by    uuid references public.profiles(id)
);
select public.attach_std_triggers('warranty_claims');

-- Warranty end per installed serial (from item warranty years and commissioning date).
create or replace view public.warranty_v with (security_invoker = true) as
select sn.serial, sn.project_id, p.project_code, i.id item_id, i.name item, i.make, i.category,
       p.commissioning_date,
       (p.commissioning_date + make_interval(months => (coalesce(i.product_warranty_years, 0) * 12)::int))::date product_warranty_until,
       (p.commissioning_date + make_interval(months => (coalesce(i.performance_warranty_years, 0) * 12)::int))::date performance_warranty_until
from public.serial_numbers sn
join public.items i on i.id = sn.item_id
join public.projects p on p.id = sn.project_id;

-- ---------------------------------------------------------------------
-- Inventory: godowns and a stock ledger (opening, purchase, issue, adjust, return)
-- ---------------------------------------------------------------------
create table public.godowns (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  address    text,
  is_active  boolean not null default true
);
insert into public.godowns (name, address) values ('Main Godown', 'Jaipur');

create table public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.items(id),
  godown_id   uuid not null references public.godowns(id),
  kind        text not null check (kind in ('opening','purchase','issue','adjustment','return','transfer')),
  quantity    numeric(12,3) not null check (quantity <> 0),    -- + in, − out
  rate        numeric(12,2),
  project_id  uuid references public.projects(id),
  reference   text,
  reason      text,
  moved_on    date not null default current_date,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);
create index stock_movements_item_idx on public.stock_movements (item_id, godown_id);
create trigger stock_movements_audit after insert or update or delete on public.stock_movements
  for each row execute function public.tg_audit();

create or replace view public.stock_summary_v with (security_invoker = true) as
select i.id item_id, i.name, i.make, i.unit, i.category, i.reorder_level, i.standard_rate,
       coalesce(sum(m.quantity), 0)::numeric(12,3) on_hand,
       (coalesce(sum(m.quantity), 0) * i.standard_rate)::numeric(12,2) value,
       coalesce(sum(m.quantity), 0) <= i.reorder_level as low
from public.items i
left join public.stock_movements m on m.item_id = i.id
where i.is_active and not i.is_deleted and i.category not in ('labour','transport')
group by i.id;

-- An issue cannot take stock below zero in that godown.
create or replace function public.tg_stock_check()
returns trigger language plpgsql as $$
declare v numeric;
begin
  if new.quantity < 0 and new.kind in ('issue','transfer') then
    select coalesce(sum(quantity), 0) into v from public.stock_movements where item_id = new.item_id and godown_id = new.godown_id;
    if v + new.quantity < 0 then
      raise exception 'Only % in stock in this godown.', v;
    end if;
  end if;
  return new;
end $$;
create trigger stock_movements_check before insert on public.stock_movements
  for each row execute function public.tg_stock_check();

-- ---------------------------------------------------------------------
-- Attendance: punch in / out with location and optional selfie
-- ---------------------------------------------------------------------
create table public.attendance_punches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) default auth.uid(),
  kind        text not null check (kind in ('in','out')),
  punched_at  timestamptz not null default now(),
  lat         numeric(10,7),
  lng         numeric(10,7),
  accuracy_m  numeric(8,1),
  selfie_path text,
  project_id  uuid references public.projects(id),
  note        text
);
create index attendance_user_idx on public.attendance_punches (user_id, punched_at desc);

-- ---------------------------------------------------------------------
-- Permissions for the new modules
-- ---------------------------------------------------------------------
with m(role_code, module, v, c, e, a, scope) as (values
  ('pm','after_sales', true, true, true, false,'all'),
  ('pm','inventory',   true, true, true, false,'all'),
  ('purchase','inventory', true, true, true, false,'all'),
  ('accounts','inventory', true, false,false,false,'all'),
  ('accounts','after_sales', true, false,false,false,'all'),
  ('sales','after_sales', true, true, false,false,'all'),
  ('survey','after_sales', true, false,true, false,'all'),
  ('survey','attendance', true, true, false,false,'own'),
  ('pm','attendance',     true, true, false,false,'own'),
  ('sales','attendance',  true, true, false,false,'own'),
  ('purchase','attendance',true,true, false,false,'own'),
  ('accounts','attendance',true,true, false,false,'own'),
  ('liaison','attendance',true, true, false,false,'own')
)
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_approve, scope)
select r.id, m.module, m.v, m.c, m.e, m.a, m.scope from m join public.roles r on r.code = m.role_code
on conflict (role_id, module) do nothing;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.quotation_assets enable row level security;
alter table public.service_tickets enable row level security;
alter table public.amc_contracts enable row level security;
alter table public.amc_visits enable row level security;
alter table public.warranty_claims enable row level security;
alter table public.godowns enable row level security;
alter table public.stock_movements enable row level security;
alter table public.attendance_punches enable row level security;

create policy quotation_assets_select on public.quotation_assets for select to authenticated using (true);
create policy quotation_assets_write on public.quotation_assets for all to authenticated
  using (public.has_perm('quotation','edit') or public.has_perm('settings','edit'))
  with check (public.has_perm('quotation','edit') or public.has_perm('settings','edit'));

select public.apply_module_policies('service_tickets', 'after_sales');
select public.apply_module_policies('amc_contracts', 'after_sales');
select public.apply_module_policies('amc_visits', 'after_sales');
select public.apply_module_policies('warranty_claims', 'after_sales');
select public.apply_module_policies('stock_movements', 'inventory');

create policy godowns_select on public.godowns for select to authenticated using (true);
create policy godowns_write on public.godowns for all to authenticated
  using (public.has_perm('inventory','edit') or public.has_perm('settings','edit'))
  with check (public.has_perm('inventory','edit') or public.has_perm('settings','edit'));

-- Own punches for everyone; the Owner (and 'all' scope) sees the team.
create policy attendance_select on public.attendance_punches for select to authenticated
  using (user_id = auth.uid() or public.is_admin() or public.perm_scope('attendance') = 'all');
create policy attendance_insert on public.attendance_punches for insert to authenticated
  with check (user_id = auth.uid() and (public.has_perm('attendance','create') or public.is_admin()));

-- New service ticket → technician notified.
create or replace function public.tg_ticket_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.technician_id is not null and (tg_op = 'INSERT' or new.technician_id is distinct from old.technician_id) then
    perform notify_user(new.technician_id, 'ticket_assigned', 'Service ticket ' || new.ticket_no,
                        replace(new.issue_type, '_', ' ') || ': ' || left(new.description, 80), '/after-sales/' || new.id);
  end if;
  if new.status = 'resolved' and (tg_op = 'INSERT' or old.status is distinct from 'resolved') then
    new.resolved_on := coalesce(new.resolved_on, current_date);
  end if;
  return new;
end $$;
create trigger service_tickets_notify before insert or update on public.service_tickets
  for each row execute function public.tg_ticket_notify();

-- ---------------------------------------------------------------------
-- Public solar calculator widget → creates a lead (called with the widget key)
-- ---------------------------------------------------------------------
insert into public.lead_sources (name, sort_order)
values ('Website Solar Calculator', 9) on conflict (name) do nothing;

create or replace function public.widget_create_lead(
  p_key uuid, p_name text, p_mobile text, p_email text, p_city text, p_pin text,
  p_monthly_bill numeric, p_kw numeric, p_note text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_id uuid; v_mobile text := regexp_replace(coalesce(p_mobile, ''), '\D', '', 'g');
begin
  if not exists (select 1 from company_profile where widget_key = p_key) then
    raise exception 'Invalid widget key';
  end if;
  v_mobile := right(v_mobile, 10);
  if v_mobile !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Enter your name'; end if;
  -- Same mobile already enquired today → do not create a duplicate.
  select id into v_id from leads where mobile = v_mobile and created_at > now() - interval '1 day' limit 1;
  if v_id is not null then return v_id; end if;
  select ur.user_id into v_owner from user_roles ur join roles r on r.id = ur.role_id where r.code = 'admin' limit 1;
  insert into leads (customer_name, mobile, email, city, pin, state_code, source_id, segment, monthly_bill,
                     sanctioned_load_kw, assigned_to, follow_up_date, notes, created_by)
  values (btrim(p_name), v_mobile, nullif(btrim(p_email), ''), nullif(btrim(p_city), ''),
          case when p_pin ~ '^[1-9][0-9]{5}$' then p_pin end,
          (select state_code from company_profile where id = 1), (select id from lead_sources where name = 'Website Solar Calculator'),
          'residential', p_monthly_bill, null, v_owner, current_date,
          'Website calculator: suggested ' || coalesce(p_kw::text, '?') || ' kW. ' || coalesce(p_note, ''), v_owner)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.widget_create_lead(uuid, text, text, text, text, text, numeric, numeric, text) from public;
grant execute on function public.widget_create_lead(uuid, text, text, text, text, text, numeric, numeric, text) to anon, authenticated;
