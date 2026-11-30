-- =====================================================================
-- Solar EPC ERP · Phase 1 · 002 Masters
-- Location (states/districts/DISCOMs), lead sources, items, BOM templates,
-- subsidy rules, financiers, milestone + instalment templates, message templates.
-- =====================================================================

create table public.states (
  code       text primary key,          -- GST state code, e.g. '08' for Rajasthan
  name       text not null unique,
  is_active  boolean not null default true
);

create table public.districts (
  id         uuid primary key default gen_random_uuid(),
  state_code text not null references public.states(code),
  name       text not null,
  is_active  boolean not null default true,
  unique (state_code, name)
);

create table public.discoms (
  id         uuid primary key default gen_random_uuid(),
  state_code text not null references public.states(code),
  code       text not null,             -- JVVNL, AVVNL, JdVVNL
  name       text not null,
  is_active  boolean not null default true,
  unique (state_code, code)
);

create table public.lead_sources (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  sort_order int not null default 0,
  is_active  boolean not null default true
);

create table public.financiers (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  contact_name text,
  mobile       text,
  email        text,
  is_active    boolean not null default true
);

-- ---------------------------------------------------------------------
-- Items
-- ---------------------------------------------------------------------
create table public.items (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  make          text,
  category      text not null check (category in
                  ('panel','inverter','battery','structure','dc_cable','ac_cable','acdb','dcdb',
                   'earthing','lightning_arrestor','connector','net_meter','labour','transport','other')),
  unit          text not null default 'Nos',
  hsn           text,
  gst_rate      numeric(5,2) not null default 0 check (gst_rate >= 0 and gst_rate <= 28),
  is_serialised boolean not null default false,
  is_dcr        boolean not null default false,
  standard_rate numeric(12,2) not null default 0 check (standard_rate >= 0),
  wattage_wp    numeric(8,2),           -- for panels, e.g. 545
  is_active     boolean not null default true,
  is_deleted    boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid,
  updated_by    uuid
);
select public.attach_std_triggers('items');

-- ---------------------------------------------------------------------
-- BOM templates, e.g. "3 kW On-grid DCR"
-- ---------------------------------------------------------------------
create table public.bom_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  system_type text not null check (system_type in ('on_grid','hybrid','off_grid')),
  kwp         numeric(8,2) not null check (kwp > 0),
  is_dcr      boolean not null default true,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  updated_by  uuid
);
select public.attach_std_triggers('bom_templates');

create table public.bom_template_lines (
  id           uuid primary key default gen_random_uuid(),
  template_id  uuid not null references public.bom_templates(id) on delete cascade,
  item_id      uuid not null references public.items(id),
  quantity     numeric(12,3) not null check (quantity > 0),
  scales_with_kw boolean not null default false,  -- quantity is per kW of template size
  sort_order   int not null default 0
);

-- ---------------------------------------------------------------------
-- Subsidy masters
-- ---------------------------------------------------------------------
-- Central subsidy (PM Surya Ghar) slabs. Example: up to 2 kW 30,000/kW; 2-3 kW +18,000/kW; cap 78,000.
create table public.central_subsidy_slabs (
  id           uuid primary key default gen_random_uuid(),
  segment      text not null default 'residential',
  from_kw      numeric(8,2) not null,
  to_kw        numeric(8,2) not null,
  rate_per_kw  numeric(12,2) not null,
  max_amount   numeric(12,2),           -- overall cap (stored on each slab, max used)
  valid_from   date not null default current_date,
  valid_to     date,
  is_active    boolean not null default true,
  check (to_kw > from_kw)
);

create table public.state_subsidy_rules (
  id           uuid primary key default gen_random_uuid(),
  state_code   text not null references public.states(code),
  segment      text not null default 'residential',
  rate_per_kw  numeric(12,2) not null default 0,
  max_amount   numeric(12,2),
  valid_from   date not null default current_date,
  valid_to     date,
  is_active    boolean not null default true
);

-- ---------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------
create table public.milestone_template (
  id         uuid primary key default gen_random_uuid(),
  sequence   int not null unique,
  name       text not null,
  code       text not null unique,      -- kickoff, material_received, structure, panels,
                                        -- inverter_wiring, commissioning, handover
  proof_required boolean not null default true,
  is_active  boolean not null default true
);

create table public.instalment_templates (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  lines      jsonb not null default '[]',  -- [{name, payer, mode:'pct'|'amount', value, trigger}]
  is_active  boolean not null default true
);

create table public.message_templates (
  id         uuid primary key default gen_random_uuid(),
  event      text not null,               -- lead_assigned, quote_shared, ...
  channel    text not null check (channel in ('whatsapp','email','in_app')),
  subject    text,
  body       text not null,
  is_active  boolean not null default true,
  unique (event, channel)
);

create table public.terms_templates (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('quotation','po','invoice','warranty')),
  name       text not null,
  body       text not null,
  is_default boolean not null default false
);
