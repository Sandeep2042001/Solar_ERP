-- =====================================================================
-- Solar EPC ERP · Phase 1 · 003 Customers, Leads (CRM), Survey, BOM
-- =====================================================================

create table public.customers (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  mobile           text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  alt_mobile       text check (alt_mobile is null or alt_mobile ~ '^[6-9][0-9]{9}$'),
  email            text,
  address          text,
  city             text,
  district         text,
  state_code       text references public.states(code),
  pin              text check (pin is null or pin ~ '^[1-9][0-9]{5}$'),
  consumer_number  text,
  discom_id        uuid references public.discoms(id),
  bank_name        text,               -- for subsidy reference only
  bank_account     text,
  bank_ifsc        text,
  is_deleted       boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles(id),
  updated_by       uuid references public.profiles(id)
);
create index customers_mobile_idx on public.customers (mobile);
create index customers_name_trgm on public.customers using gin (name gin_trgm_ops);
select public.attach_std_triggers('customers');

-- ---------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------
create type public.lead_status as enum
  ('new','contacted','survey_scheduled','quote_sent','negotiation','won','lost','junk');

create table public.leads (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        uuid references public.customers(id),
  customer_name      text not null,
  mobile             text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  alt_mobile         text check (alt_mobile is null or alt_mobile ~ '^[6-9][0-9]{9}$'),
  email              text,
  address            text,
  city               text,
  district           text,
  state_code         text not null references public.states(code),
  pin                text check (pin is null or pin ~ '^[1-9][0-9]{5}$'),
  source_id          uuid not null references public.lead_sources(id),
  segment            text not null check (segment in ('residential','commercial','industrial')),
  monthly_bill       numeric(12,2) check (monthly_bill is null or monthly_bill >= 0),
  sanctioned_load_kw numeric(8,2) check (sanctioned_load_kw is null or sanctioned_load_kw >= 0),
  discom_id          uuid references public.discoms(id),
  roof_ownership     text check (roof_ownership is null or roof_ownership in ('owned','rented','shared')),
  roof_type          text check (roof_type is null or roof_type in ('rcc','tin_shed','asbestos','ground','other')),
  assigned_to        uuid not null references public.profiles(id),
  status             public.lead_status not null default 'new',
  follow_up_date     date,
  lost_reason        text,
  notes              text,
  is_deleted         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles(id),
  updated_by         uuid references public.profiles(id),

  -- Every open lead needs a follow-up date.
  constraint leads_follow_up_required check (
    status in ('won','lost','junk') or follow_up_date is not null),
  -- Lost needs a reason.
  constraint leads_lost_reason_required check (
    status <> 'lost' or nullif(btrim(lost_reason), '') is not null)
);
create index leads_status_idx      on public.leads (status) where not is_deleted;
create index leads_assigned_idx    on public.leads (assigned_to) where not is_deleted;
create index leads_mobile_idx      on public.leads (mobile);
create index leads_followup_idx    on public.leads (follow_up_date) where not is_deleted;
create index leads_created_idx     on public.leads (created_at desc);
create index leads_name_trgm       on public.leads using gin (customer_name gin_trgm_ops);
select public.attach_std_triggers('leads');

-- Timeline: notes, status changes, calls. Never edited, never deleted.
create table public.lead_activities (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  kind        text not null check (kind in ('note','status','call','whatsapp','system')),
  body        text,
  from_status public.lead_status,
  to_status   public.lead_status,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);
create index lead_activities_lead_idx on public.lead_activities (lead_id, created_at desc);

-- Rank of each open status, used to allow only forward moves.
create or replace function public.lead_status_rank(s public.lead_status)
returns int language sql immutable as $$
  select case s when 'new' then 1 when 'contacted' then 2 when 'survey_scheduled' then 3
                when 'quote_sent' then 4 when 'negotiation' then 5 when 'won' then 6
                else 0 end
$$;

-- Enforce status rules (section 11) and keep the customer record in sync.
create or replace function public.tg_leads_rules()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_customer uuid;
begin
  -- Link / create the customer by mobile number.
  if tg_op = 'INSERT' and new.customer_id is null then
    select id into v_customer from customers where mobile = new.mobile and not is_deleted
      order by created_at limit 1;
    if v_customer is null then
      insert into customers (name, mobile, alt_mobile, email, address, city, district, state_code, pin, discom_id)
      values (new.customer_name, new.mobile, new.alt_mobile, new.email, new.address, new.city,
              new.district, new.state_code, new.pin, new.discom_id)
      returning id into v_customer;
    end if;
    new.customer_id := v_customer;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'won' then
      raise exception 'A lead becomes Won only when its quotation is accepted.';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    -- Won only through an accepted quotation (accept_quotation sets this flag).
    if new.status = 'won' and coalesce(current_setting('app.via_quotation', true), '') <> 'on' then
      raise exception 'A lead becomes Won only when its quotation is accepted.';
    end if;
    if old.status = 'won' then
      raise exception 'A Won lead cannot change status.';
    end if;
    if old.status in ('lost','junk') then
      if new.status <> 'contacted' or not public.is_admin() then
        raise exception 'Only the Owner can reopen a Lost or Junk lead, and only to Contacted.';
      end if;
      new.lost_reason := null;
    elsif new.status in ('new','contacted','survey_scheduled','quote_sent','negotiation') then
      if public.lead_status_rank(new.status) < public.lead_status_rank(old.status) then
        raise exception 'Lead status can only move forward (% → % is not allowed).', old.status, new.status;
      end if;
    end if;
    if new.status in ('lost','junk','won') then
      new.follow_up_date := coalesce(new.follow_up_date, old.follow_up_date);
    end if;
  end if;
  return new;
end $$;

create trigger leads_rules before insert or update on public.leads
  for each row execute function public.tg_leads_rules();

-- Log status changes on the lead timeline.
create or replace function public.tg_leads_log_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into lead_activities (lead_id, kind, body, to_status, created_by)
    values (new.id, 'system', 'Lead created', new.status, coalesce(auth.uid(), new.created_by));
  elsif new.status is distinct from old.status then
    insert into lead_activities (lead_id, kind, body, from_status, to_status, created_by)
    values (new.id, 'status',
            case when new.status = 'lost' then 'Reason: ' || new.lost_reason end,
            old.status, new.status, auth.uid());
  elsif new.assigned_to is distinct from old.assigned_to then
    insert into lead_activities (lead_id, kind, body, created_by)
    values (new.id, 'system', 'Lead reassigned', auth.uid());
  end if;
  return new;
end $$;

create trigger leads_log_status after insert or update on public.leads
  for each row execute function public.tg_leads_log_status();

-- ---------------------------------------------------------------------
-- Site survey
-- ---------------------------------------------------------------------
create table public.surveys (
  id                 uuid primary key default gen_random_uuid(),
  lead_id            uuid not null references public.leads(id),
  engineer_id        uuid not null references public.profiles(id),
  scheduled_at       timestamptz not null,
  status             text not null default 'scheduled'
                       check (status in ('scheduled','in_progress','completed','cancelled')),
  surveyed_at        timestamptz,
  gps_lat            numeric(10,7),
  gps_lng            numeric(10,7),
  roof_type          text,
  usable_area_sqft   numeric(10,2),
  roof_height_floors text,
  shading            text check (shading is null or shading in ('none','partial','heavy')),
  orientation        text,
  structure_type     text,
  connection_type    text check (connection_type is null or connection_type in ('single_phase','three_phase')),
  sanctioned_load_kw numeric(8,2),
  avg_monthly_units  numeric(10,2),
  earthing_condition text,
  dc_cable_m         numeric(8,2),
  ac_cable_m         numeric(8,2),
  inverter_location  text,
  recommended_kwp    numeric(8,2),
  customer_signature_path text,
  notes              text,
  cancel_reason      text,
  is_deleted         boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles(id),
  updated_by         uuid references public.profiles(id)
);
create index surveys_lead_idx on public.surveys (lead_id);
create index surveys_engineer_idx on public.surveys (engineer_id, scheduled_at);
select public.attach_std_triggers('surveys');

create table public.survey_photos (
  id          uuid primary key default gen_random_uuid(),
  survey_id   uuid not null references public.surveys(id) on delete cascade,
  kind        text not null check (kind in ('roof','meter','db','inverter_wall','other')),
  file_path   text not null,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) default auth.uid()
);

-- Completed requires minimum 4 photos and a recommended kW.
create or replace function public.tg_survey_complete_check()
returns trigger language plpgsql as $$
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    if new.recommended_kwp is null or new.recommended_kwp <= 0 then
      raise exception 'Survey cannot be completed without a recommended system size (kWp).';
    end if;
    if (select count(*) from public.survey_photos where survey_id = new.id) < 4 then
      raise exception 'Survey cannot be completed with fewer than 4 photos (roof, meter, DB, inverter wall).';
    end if;
  end if;
  return new;
end $$;
create trigger surveys_complete_check before update on public.surveys
  for each row execute function public.tg_survey_complete_check();

-- ---------------------------------------------------------------------
-- Design & BOM
-- ---------------------------------------------------------------------
create table public.boms (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads(id),
  survey_id    uuid references public.surveys(id),
  template_id  uuid references public.bom_templates(id),
  system_type  text not null check (system_type in ('on_grid','hybrid','off_grid')),
  kwp          numeric(8,2) not null check (kwp > 0),
  is_dcr       boolean not null default true,
  status       text not null default 'draft' check (status in ('draft','approved')),
  approved_by  uuid references public.profiles(id),
  approved_at  timestamptz,
  is_deleted   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references public.profiles(id),
  updated_by   uuid references public.profiles(id)
);
create index boms_lead_idx on public.boms (lead_id);
select public.attach_std_triggers('boms');

create table public.bom_lines (
  id         uuid primary key default gen_random_uuid(),
  bom_id     uuid not null references public.boms(id) on delete cascade,
  item_id    uuid not null references public.items(id),
  quantity   numeric(12,3) not null check (quantity > 0),
  unit       text not null,
  sort_order int not null default 0
);
create index bom_lines_bom_idx on public.bom_lines (bom_id);
