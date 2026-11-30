-- =====================================================================
-- Solar EPC ERP · Phase 1 · 008 Starting masters
-- Roles with default permissions (from spec section 3), Rajasthan / Jaipur,
-- DISCOMs, lead sources, milestone template, thresholds, subsidy slabs.
-- Admin can change all of this later from Settings, no code change needed.
-- =====================================================================

insert into public.roles (code, name, description, is_system) values
  ('admin',    'Owner / Admin',     'Sees and approves everything', true),
  ('sales',    'Sales Executive',   'Own leads and quotations', false),
  ('survey',   'Survey Engineer',   'Assigned site surveys and BOM', false),
  ('pm',       'Project Manager',   'Assigned projects, milestones and GRN at site', false),
  ('purchase', 'Purchase',          'Vendors, RFQ and purchase orders', false),
  ('accounts', 'Accounts',          'Customer payments, loans, invoices and vendor bills', false),
  ('liaison',  'Liaison (Subsidy)', 'Subsidy, WCR, Service Order and net metering', false);

-- helper to keep the matrix readable: (role, module, v, c, e, a, scope)
with m(role_code, module, v, c, e, a, scope) as (values
  -- Sales Executive
  ('sales','leads',        true, true, true, false,'own'),
  ('sales','survey',       true, false,false,false,'all'),
  ('sales','quotation',    true, true, true, false,'own'),
  ('sales','projects',     true, false,false,false,'own'),
  ('sales','subsidy',      true, false,false,false,'all'),
  ('sales','payments',     true, false,false,false,'all'),
  -- Survey Engineer
  ('survey','leads',       true, false,false,false,'assigned'),
  ('survey','survey',      true, true, true, false,'assigned'),
  ('survey','quotation',   true, false,false,false,'all'),
  -- Project Manager
  ('pm','leads',           true, false,false,false,'all'),
  ('pm','survey',          true, false,false,false,'all'),
  ('pm','quotation',       true, false,false,false,'all'),
  ('pm','projects',        true, true, true, false,'assigned'),
  ('pm','procurement',     true, true, false,false,'all'),
  ('pm','grn',             true, true, true, false,'all'),
  ('pm','subsidy',         true, false,false,false,'all'),
  ('pm','payments',        true, false,false,false,'all'),
  ('pm','vendor_bills',    true, false,false,false,'all'),
  ('pm','closure',         true, true, false,false,'all'),
  -- Purchase
  ('purchase','survey',    true, false,false,false,'all'),
  ('purchase','quotation', true, false,false,false,'all'),
  ('purchase','projects',  true, false,false,false,'all'),
  ('purchase','procurement',true,true, true, false,'all'),
  ('purchase','grn',       true, false,false,false,'all'),
  ('purchase','vendor_bills',true,false,false,false,'all'),
  -- Accounts
  ('accounts','quotation', true, false,false,false,'all'),
  ('accounts','projects',  true, false,false,false,'all'),
  ('accounts','procurement',true,false,false,false,'all'),
  ('accounts','grn',       true, false,false,false,'all'),
  ('accounts','subsidy',   true, false,false,false,'all'),
  ('accounts','payments',  true, true, true, false,'all'),
  ('accounts','vendor_bills',true,true,true, false,'all'),
  ('accounts','closure',   true, false,false,false,'all'),
  ('accounts','reports',   true, false,false,false,'all'),
  -- Liaison (Subsidy)
  ('liaison','quotation',  true, false,false,false,'all'),
  ('liaison','projects',   true, false,false,false,'all'),
  ('liaison','subsidy',    true, true, true, false,'all'),
  ('liaison','payments',   true, false,false,false,'all')
)
insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_approve, scope)
select r.id, m.module, m.v, m.c, m.e, m.a, m.scope
from m join public.roles r on r.code = m.role_code;

-- ---------------------------------------------------------------------
-- Location: Rajasthan (launch: Jaipur)
-- ---------------------------------------------------------------------
insert into public.states (code, name) values ('08', 'Rajasthan');

insert into public.districts (state_code, name)
select '08', d from unnest(array['Jaipur','Ajmer','Alwar','Bhilwara','Bikaner','Jodhpur','Kota',
  'Sikar','Tonk','Udaipur','Dausa','Jhunjhunu']) as d;

insert into public.discoms (state_code, code, name) values
  ('08', 'JVVNL',  'Jaipur Vidyut Vitran Nigam Ltd'),
  ('08', 'AVVNL',  'Ajmer Vidyut Vitran Nigam Ltd'),
  ('08', 'JdVVNL', 'Jodhpur Vidyut Vitran Nigam Ltd');

insert into public.lead_sources (name, sort_order) values
  ('Walk-in',1),('Referral',2),('Meta ads',3),('Google ads',4),('IndiaMART',5),
  ('Website',6),('Channel partner',7),('Other',8);

-- ---------------------------------------------------------------------
-- Default milestone template (spec section 7)
-- ---------------------------------------------------------------------
insert into public.milestone_template (sequence, code, name) values
  (1, 'kickoff',           'Project kickoff and site plan'),
  (2, 'material_received', 'Material received at site'),
  (3, 'structure',         'Structure installed'),
  (4, 'panels',            'Panels mounted'),
  (5, 'inverter_wiring',   'Inverter and wiring complete'),
  (6, 'commissioning',     'Testing and commissioning'),
  (7, 'handover',          'Handover to customer');

-- ---------------------------------------------------------------------
-- Configurable thresholds
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value, description) values
  ('discount_approval_pct',  '5',      'Discount above this % of grand total needs Owner approval (to be confirmed)'),
  ('po_approval_limit',      '200000', 'PO value above this (₹) needs Owner approval (to be confirmed)'),
  ('quote_validity_days',    '15',     'Default quotation validity in days'),
  ('subsidy_stuck_days',     '45',     'Subsidy record is Stuck after this many days in one stage'),
  ('loan_stuck_days',        '21',     'Loan record is Stuck after this many days in one status'),
  ('bill_rate_tolerance_pct','0',      'Vendor bill rate tolerance vs PO rate (%)'),
  ('over_bom_pct',           '5',      'Ordering more than this % above BOM needs PM approval'),
  ('material_variance_pct',  '5',      'Highlight material variance above this %'),
  ('session_timeout_min',    '30',     'Log out after this many idle minutes'),
  ('followup_digest_time',   '"09:00"','Daily follow-up reminder time');

insert into public.company_profile (id, name, state_code, city) values (1, 'Solar EPC Company', '08', 'Jaipur');

-- ---------------------------------------------------------------------
-- PM Surya Ghar central subsidy (residential). Verify current rates before go-live.
-- Up to 2 kW: ₹30,000/kW; 2–3 kW: ₹18,000/kW; capped at ₹78,000.
-- ---------------------------------------------------------------------
insert into public.central_subsidy_slabs (segment, from_kw, to_kw, rate_per_kw, max_amount) values
  ('residential', 0, 2, 30000, 78000),
  ('residential', 2, 3, 18000, 78000);

-- State subsidy for Rajasthan: placeholder at ₹0. Liaison / admin sets the real rule in Settings.
insert into public.state_subsidy_rules (state_code, segment, rate_per_kw, max_amount) values
  ('08', 'residential', 0, 0);

insert into public.terms_templates (kind, name, body, is_default) values
  ('quotation', 'Standard terms',
   E'1. Prices are valid till the validity date shown on this quotation.\n2. Subsidy (if any) is credited by the government directly to the customer''s bank account. The customer pays the full grand total to the company.\n3. Installation timelines depend on DISCOM approvals and site readiness.\n4. Payment as per the instalment schedule in this quotation.',
   true);
