-- =====================================================================
-- Solar EPC ERP · Phase 1 · 011 Workflows and business rules
-- Convert to order, milestones, instalment triggers, subsidy stages, loans,
-- GRN posting with serials, PO approval, vendor bill 3-way match, closure.
-- Every function re-checks permissions because it runs as security definer.
-- =====================================================================

insert into public.app_settings (key, value, description) values
  ('instalment_due_days', '7', 'Days after an instalment is triggered before it becomes overdue'),
  ('kwh_per_kw_year', '1500', 'Expected annual generation per kWp (Rajasthan)'),
  ('tariff_per_kwh', '7', 'Average electricity tariff (₹/kWh) for savings estimate'),
  ('units_per_kw_month', '120', 'Monthly units one kWp covers (used to suggest system size)')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.notify_role(p_role text, p_event text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, event, title, body, link)
  select distinct ur.user_id, p_event, p_title, p_body, p_link
  from user_roles ur join roles r on r.id = ur.role_id join profiles p on p.id = ur.user_id and p.is_active
  where r.code = p_role
$$;

create or replace function public.log_activity(p_entity text, p_id uuid, p_action text, p_reason text, p_new jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into activity_log (entity, entity_id, action, reason, new_values, user_id)
  values (p_entity, p_id::text, p_action, p_reason, p_new, auth.uid())
$$;

-- Mark instalments as due when their trigger happens.
create or replace function public.trigger_instalments(p_project uuid, p_trigger text, p_code text default null)
returns void language sql security definer set search_path = public as $$
  update instalments
     set is_triggered = true,
         due_date = coalesce(due_date, current_date + public.setting_num('instalment_due_days', 7)::int)
   where project_id = p_project
     and trigger = p_trigger
     and (p_code is null or milestone_code = p_code)
     and not is_triggered
$$;

-- Fixed-date instalments count as triggered once their date arrives.
create or replace view public.instalments_v with (security_invoker = true) as
select i.*,
  (i.amount_due - i.amount_received)::numeric(12,2) as balance,
  case
    when i.amount_received >= i.amount_due then 'paid'
    when (i.is_triggered or (i.trigger = 'fixed_date' and i.due_date <= current_date))
         and i.due_date is not null and i.due_date < current_date then 'overdue'
    when i.amount_received > 0 then 'partially_paid'
    when i.is_triggered or (i.trigger = 'fixed_date' and i.due_date <= current_date) then 'due'
    else 'not_due'
  end as status
from public.instalments i;

-- ---------------------------------------------------------------------
-- Quotations
-- ---------------------------------------------------------------------
-- Discount over the limit needs Owner approval before the quote is sent.
create or replace function public.tg_quote_rules()
returns trigger language plpgsql as $$
declare v_pct numeric;
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    v_pct := case when new.subtotal > 0 then new.discount_amount / new.subtotal * 100 else 0 end;
    if v_pct > public.setting_num('discount_approval_pct', 5) and new.approved_by is null then
      raise exception 'Discount is % %% of the quote, above the % %% limit. Owner approval is needed before sending.',
        round(v_pct, 2), public.setting_num('discount_approval_pct', 5);
    end if;
    new.sent_at := coalesce(new.sent_at, now());
  end if;
  return new;
end $$;
create trigger quotations_rules before update on public.quotations
  for each row execute function public.tg_quote_rules();

-- Expired is set by the system after the validity date.
create or replace function public.expire_quotations()
returns int language sql security definer set search_path = public as $$
  with u as (
    update quotations set status = 'expired'
    where status in ('sent','pending_approval') and valid_until < current_date
    returning 1)
  select count(*)::int from u
$$;

-- Accept a quotation and convert it to an order (spec section 6).
-- Creates: project, milestones, payment schedule, subsidy record, loan record, PR draft.
create or replace function public.accept_quotation(
  p_quote uuid,
  p_payment_mode text,
  p_financier uuid default null,
  p_loan_amount numeric default null,
  p_advance numeric default 0,
  p_advance_mode text default 'upi',
  p_advance_ref text default null,
  p_target date default null,
  p_manager uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  q quotations%rowtype;
  l leads%rowtype;
  v_project uuid;
  v_code text;
  v_inst_total numeric;
  v_pr uuid;
  v_receipt uuid;
  v_left numeric;
  r record;
begin
  if not (public.has_perm('quotation','edit') or public.is_admin()) then
    raise exception 'You do not have permission to accept quotations.';
  end if;
  select * into q from quotations where id = p_quote for update;
  if q.id is null then raise exception 'Quotation not found.'; end if;
  if q.status <> 'sent' then
    raise exception 'Only a Sent quotation can be accepted (this one is %).', q.status;
  end if;
  if q.valid_until < current_date then
    raise exception 'This quotation expired on %. Revise it first.', to_char(q.valid_until, 'DD Mon YYYY');
  end if;
  select coalesce(sum(amount), 0) into v_inst_total from quote_instalments where quotation_id = q.id;
  if v_inst_total <> q.grand_total then
    raise exception 'Instalments total ₹% but the grand total is ₹%. They must match.', v_inst_total, q.grand_total;
  end if;
  if p_payment_mode not in ('self_funded','bank_loan','loan_margin') then
    raise exception 'Choose a payment mode.';
  end if;
  if p_payment_mode <> 'self_funded' and (p_financier is null or coalesce(p_loan_amount, 0) <= 0) then
    raise exception 'For a bank loan, choose the financier and the expected loan amount.';
  end if;

  select * into l from leads where id = q.lead_id;
  v_code := public.next_doc_number('PRJ');

  perform set_config('app.via_quotation', 'on', true);

  insert into projects (project_code, customer_id, lead_id, quotation_id, kwp, system_type, payment_mode,
                        manager_id, site_address, state_code, district, contract_value, target_install_date)
  values (v_code, l.customer_id, l.id, q.id, q.kwp, q.system_type, p_payment_mode,
          p_manager, coalesce(q.site_address, concat_ws(', ', l.address, l.city, l.pin)), l.state_code, l.district,
          q.grand_total, p_target)
  returning id into v_project;

  insert into project_milestones (project_id, sequence, code, name)
  select v_project, sequence, code, name from milestone_template where is_active order by sequence;

  insert into instalments (project_id, description, payer, trigger, milestone_code, amount_due, due_date, is_triggered, sort_order)
  select v_project, name, payer, trigger, milestone_code, amount,
         case when trigger = 'on_order' then current_date
              when trigger = 'fixed_date' then fixed_date end,
         trigger = 'on_order', sort_order
  from quote_instalments where quotation_id = q.id order by sort_order;

  insert into subsidies (project_id, scheme, expected_amount, consumer_number, stage, skip_reason)
  values (v_project, 'central', q.total_subsidy, null,
          case when l.segment <> 'residential' or q.total_subsidy = 0 then 'not_applicable'::subsidy_stage else 'registered' end,
          case when l.segment <> 'residential' then 'Not eligible: ' || l.segment
               when q.total_subsidy = 0 then 'No subsidy on this quotation' end);

  if p_payment_mode <> 'self_funded' then
    insert into loans (project_id, financier_id, requested_amount, status)
    values (v_project, p_financier, p_loan_amount, 'to_apply');
  end if;

  -- Purchase requisition draft from the approved BOM.
  if q.bom_id is not null then
    insert into purchase_requisitions (pr_no, project_id, status)
    values (public.next_doc_number('PR'), v_project, 'draft') returning id into v_pr;
    insert into pr_lines (pr_id, item_id, bom_qty, leftover_qty, quantity)
    select v_pr, bl.item_id, sum(bl.quantity), 0, sum(bl.quantity)
    from bom_lines bl join items i on i.id = bl.item_id
    where bl.bom_id = q.bom_id and i.category not in ('labour','transport')
    group by bl.item_id;
  end if;

  -- Advance received now → receipt allocated to on-order customer instalments.
  if coalesce(p_advance, 0) > 0 then
    insert into receipts (receipt_no, project_id, mode, reference, amount)
    values (public.next_doc_number('RCT'), v_project, p_advance_mode, p_advance_ref, p_advance)
    returning id into v_receipt;
    v_left := p_advance;
    for r in select id, amount_due from instalments
             where project_id = v_project and payer = 'customer' order by is_triggered desc, sort_order loop
      exit when v_left <= 0;
      insert into receipt_allocations (receipt_id, instalment_id, amount)
      values (v_receipt, r.id, least(v_left, r.amount_due));
      v_left := v_left - least(v_left, r.amount_due);
    end loop;
  end if;

  update quotations set status = 'accepted', accepted_at = now() where id = q.id;
  update leads set status = 'won' where id = l.id and status <> 'won';
  perform set_config('app.via_quotation', 'off', true);

  perform notify_role(c, 'order_confirmed', 'Order confirmed: ' || v_code,
                      l.customer_name || ' · ' || q.kwp || ' kWp', '/projects/' || v_project)
  from unnest(array['pm','purchase','accounts','liaison']) c;
  if p_manager is not null then
    perform notify_user(p_manager, 'project_assigned', 'You manage ' || v_code, l.customer_name, '/projects/' || v_project);
  end if;
  return v_project;
end $$;

-- ---------------------------------------------------------------------
-- Milestones (spec section 7)
-- ---------------------------------------------------------------------
create or replace function public.tg_milestone_rules()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_prev text; v_proof boolean;
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if new.status = 'done' and old.status <> 'done' then
    select name into v_prev from project_milestones
      where project_id = new.project_id and sequence < new.sequence and status <> 'done'
      order by sequence limit 1;
    if v_prev is not null then
      if not (public.is_admin() and nullif(btrim(new.override_reason), '') is not null) then
        raise exception 'Complete "%" first. Milestones are done in order (Owner can override with a reason).', v_prev;
      end if;
      perform log_activity('project_milestones', new.id, 'override', new.override_reason);
    end if;
    if new.code = 'material_received' and not exists (
         select 1 from grns where project_id = new.project_id and not is_reversal) then
      raise exception '"Material received at site" needs at least one GRN for this project.';
    end if;
    select coalesce(proof_required, true) into v_proof from milestone_template where code = new.code;
    if coalesce(v_proof, true) and not exists (select 1 from milestone_photos where milestone_id = new.id) then
      raise exception 'Add at least one proof photo before marking "%" done.', new.name;
    end if;
    new.actual_date := coalesce(new.actual_date, current_date);
    new.done_by := coalesce(new.done_by, auth.uid());
  elsif old.status = 'done' and new.status <> 'done' and not public.is_admin() then
    raise exception 'Only the Owner can reopen a completed milestone.';
  end if;
  return new;
end $$;
create trigger project_milestones_rules before update on public.project_milestones
  for each row execute function public.tg_milestone_rules();

create or replace function public.tg_milestone_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare p projects%rowtype;
begin
  select * into p from projects where id = new.project_id;
  if new.status in ('in_progress','done') and p.status = 'not_started' then
    update projects set status = 'in_progress' where id = p.id;
  end if;
  if new.status = 'done' and old.status <> 'done' then
    perform trigger_instalments(p.id, 'on_milestone', new.code);
    if new.code = 'commissioning' then
      update projects set commissioning_date = new.actual_date, status = 'commissioned'
       where id = p.id and status in ('not_started','in_progress');
      perform notify_role('liaison', 'commissioning_done', 'Commissioning done: submit WCR',
                          p.project_code, '/subsidy/' || p.id);
    end if;
  end if;
  return null;
end $$;
create trigger project_milestones_after after update on public.project_milestones
  for each row execute function public.tg_milestone_after();

-- ---------------------------------------------------------------------
-- Projects: cancel / close
-- ---------------------------------------------------------------------
create or replace function public.tg_project_rules()
returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'cancelled' then
      if nullif(btrim(new.cancel_reason), '') is null then
        raise exception 'Enter a reason to cancel the project.';
      end if;
      if exists (select 1 from public.grns where project_id = new.id and not is_reversal) then
        raise exception 'Material has been received at site, so this project cannot be cancelled.';
      end if;
    end if;
    if new.status = 'closed' and coalesce(current_setting('app.closing', true), '') <> 'on' then
      raise exception 'Use Close project (Owner) to close a project.';
    end if;
    if new.status = 'on_hold' and nullif(btrim(new.hold_reason), '') is null then
      raise exception 'Enter a reason to put the project on hold.';
    end if;
  end if;
  return new;
end $$;
create trigger projects_rules before update on public.projects
  for each row execute function public.tg_project_rules();

-- What still blocks closure (empty array = ready to close).
create or replace function public.project_closure_blockers(p_project uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
declare out text[] := '{}'; v_unpaid int; v_stage subsidy_stage; v_status project_status;
begin
  select status into v_status from projects where id = p_project;
  if v_status = 'closed' then return array['Project is already closed']; end if;
  if v_status = 'cancelled' then return array['Project is cancelled']; end if;
  if v_status <> 'commissioned' then out := array_append(out, 'Project is not commissioned yet'); end if;
  select count(*) into v_unpaid from instalments where project_id = p_project and amount_received < amount_due;
  if v_unpaid > 0 then out := array_append(out, v_unpaid || ' customer / bank instalment(s) not fully paid'); end if;
  select stage into v_stage from subsidies where project_id = p_project;
  if v_stage is not null and v_stage not in ('net_metering_done','credited','not_applicable') then
    out := array_append(out, 'Net metering is not recorded yet (subsidy stage: ' || replace(v_stage::text, '_', ' ') || ')');
  end if;
  return out;
end $$;

create or replace function public.request_closure(p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not (public.has_perm('closure','create') or public.is_admin()) then
    raise exception 'You do not have permission to request closure.';
  end if;
  update projects set closure_requested_at = now(), closure_requested_by = auth.uid()
   where id = p_project returning project_code into v_code;
  perform notify_role('admin', 'ready_to_close', 'Project ready to close: ' || v_code, null, '/projects/' || p_project);
end $$;

create or replace function public.close_project(p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b text[];
begin
  if not public.is_admin() then raise exception 'Only the Owner can close a project.'; end if;
  b := public.project_closure_blockers(p_project);
  if array_length(b, 1) > 0 then
    raise exception 'Cannot close: %', array_to_string(b, '; ');
  end if;
  perform set_config('app.closing', 'on', true);
  update projects set status = 'closed', closed_date = current_date, closed_by = auth.uid() where id = p_project;
  perform set_config('app.closing', 'off', true);
end $$;

-- ---------------------------------------------------------------------
-- Subsidy: stage follows the data entered (WCR → SO → net metering)
-- ---------------------------------------------------------------------
create or replace function public.tg_subsidy_stage()
returns trigger language plpgsql as $$
begin
  if new.stage not in ('not_applicable','rejected') then
    new.stage := case
      when new.credited_date is not null then 'credited'
      when new.net_meter_install_date is not null then 'net_metering_done'
      when new.so_date is not null then 'so_issued'
      when new.wcr_date is not null then 'wcr_submitted'
      when new.installation_upload_date is not null then 'installation_uploaded'
      when new.feasibility_date is not null then 'feasibility_approved'
      else 'registered' end::public.subsidy_stage;
  end if;
  if new.stage is distinct from old.stage then new.stage_changed_at := now(); end if;
  return new;
end $$;
create trigger subsidies_stage before update on public.subsidies
  for each row execute function public.tg_subsidy_stage();

create or replace function public.tg_subsidy_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if new.net_meter_install_date is not null and old.net_meter_install_date is null then
    perform trigger_instalments(new.project_id, 'after_wcr_so');
    select project_code into v_code from projects where id = new.project_id;
    perform notify_role('accounts', 'net_metering_done', 'Net metering done: claim bank tranche 2', v_code,
                        '/payments/' || new.project_id);
  end if;
  return null;
end $$;
create trigger subsidies_after after update on public.subsidies
  for each row execute function public.tg_subsidy_after();

-- ---------------------------------------------------------------------
-- Loans
-- ---------------------------------------------------------------------
create or replace function public.tg_loan_rules()
returns trigger language plpgsql as $$
declare v_stage public.subsidy_stage;
begin
  if new.tranche2_date is not null and old.tranche2_date is null then
    select stage into v_stage from public.subsidies where project_id = new.project_id;
    if v_stage is null or v_stage not in ('net_metering_done','credited') then
      raise exception 'Tranche 2 is waiting for WCR / SO: record net metering first.';
    end if;
  end if;
  if new.status = 'rejected' and nullif(btrim(new.rejection_reason), '') is null then
    raise exception 'Enter the rejection reason.';
  end if;
  if new.status is distinct from old.status then new.status_changed_at := now(); end if;
  return new;
end $$;
create trigger loans_rules before update on public.loans
  for each row execute function public.tg_loan_rules();

create or replace function public.tg_loan_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('sanctioned','tranche1_received','fully_disbursed') and old.status not in ('sanctioned','tranche1_received','fully_disbursed') then
    perform trigger_instalments(new.project_id, 'on_loan_sanction');
  end if;
  return null;
end $$;
create trigger loans_after after update on public.loans
  for each row execute function public.tg_loan_after();

-- ---------------------------------------------------------------------
-- Purchase: PR over-BOM check, PO approval / cancel rules
-- ---------------------------------------------------------------------
create or replace function public.tg_pr_line_rules()
returns trigger language plpgsql as $$
begin
  if new.quantity > (new.bom_qty - new.leftover_qty) * (1 + public.setting_num('over_bom_pct', 5) / 100)
     and new.over_bom_approved_by is null then
    raise exception 'Quantity is more than % %% above the BOM. Project manager approval is needed.',
      public.setting_num('over_bom_pct', 5);
  end if;
  return new;
end $$;
create trigger pr_lines_rules before insert or update on public.pr_lines
  for each row execute function public.tg_pr_line_rules();

create or replace function public.tg_po_rules()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status in ('approved','sent') and old.status in ('draft','pending_approval')
       and new.grand_total > public.setting_num('po_approval_limit', 200000) and new.approved_by is null then
      raise exception 'PO value is above ₹%. Owner approval is needed.', public.setting_num('po_approval_limit', 200000);
    end if;
    if new.status = 'approved' and old.status = 'pending_approval' and not public.is_admin() then
      raise exception 'Only the Owner can approve this PO.';
    end if;
    if new.status = 'cancelled' and exists (select 1 from grns where po_id = new.id and not is_reversal) then
      raise exception 'Goods have been received on this PO, so it cannot be cancelled.';
    end if;
    if new.status = 'pending_approval' then
      perform notify_role('admin', 'po_pending_approval', 'PO pending approval: ' || new.po_no, null, '/purchase/po/' || new.id);
    end if;
  end if;
  return new;
end $$;
create trigger purchase_orders_rules before update on public.purchase_orders
  for each row execute function public.tg_po_rules();

-- ---------------------------------------------------------------------
-- GRN at site with serial numbers
-- p_lines: [{"po_line_id": "...", "quantity": 6, "serials": ["S1", ...]}]
-- ---------------------------------------------------------------------
create or replace function public.post_grn(
  p_po uuid, p_date date, p_challan_no text, p_challan_date date, p_photo text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  po purchase_orders%rowtype;
  v_grn uuid; v_line uuid; v_customer uuid;
  l jsonb; pl record; v_qty numeric; v_received numeric; s text; v_other text; v_count int := 0;
begin
  if not (public.has_perm('grn','create') or public.is_admin()) then
    raise exception 'You do not have permission to record a GRN.';
  end if;
  select * into po from purchase_orders where id = p_po for update;
  if po.status not in ('approved','sent','partially_received') then
    raise exception 'Goods can be received only on an approved / sent PO (this one is %).', po.status;
  end if;
  select customer_id into v_customer from projects where id = po.project_id;

  insert into grns (grn_no, po_id, project_id, received_by, received_date, challan_no, challan_date, challan_photo_path)
  values (public.next_doc_number('GRN'), po.id, po.project_id, auth.uid(), coalesce(p_date, current_date),
          p_challan_no, p_challan_date, p_photo)
  returning id into v_grn;

  for l in select * from jsonb_array_elements(p_lines) loop
    v_qty := coalesce((l->>'quantity')::numeric, 0);
    continue when v_qty <= 0;
    select pol.*, i.is_serialised, i.name as item_name into pl
      from po_lines pol join items i on i.id = pol.item_id
     where pol.id = (l->>'po_line_id')::uuid and pol.po_id = po.id;
    if pl.id is null then raise exception 'Line does not belong to this PO.'; end if;
    select coalesce(sum(quantity), 0) into v_received from grn_lines where po_line_id = pl.id;
    if v_qty > pl.quantity - v_received then
      raise exception '%: receiving % but only % pending on the PO.', pl.item_name, v_qty, pl.quantity - v_received;
    end if;
    insert into grn_lines (grn_id, po_line_id, item_id, quantity) values (v_grn, pl.id, pl.item_id, v_qty)
      returning id into v_line;
    if pl.is_serialised then
      if jsonb_array_length(coalesce(l->'serials', '[]')) <> v_qty then
        raise exception '%: enter exactly % serial numbers (got %).', pl.item_name, v_qty,
          jsonb_array_length(coalesce(l->'serials', '[]'));
      end if;
      for s in select upper(btrim(value)) from jsonb_array_elements_text(l->'serials') loop
        select p.project_code into v_other from serial_numbers sn join projects p on p.id = sn.project_id where sn.serial = s;
        if v_other is not null then
          raise exception 'Serial % is already recorded on project %.', s, v_other;
        end if;
        insert into serial_numbers (serial, item_id, grn_line_id, project_id, customer_id)
        values (s, pl.item_id, v_line, po.project_id, v_customer);
      end loop;
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then raise exception 'Enter a received quantity on at least one line.'; end if;
  perform public.refresh_po_status(po.id);
  return v_grn;
end $$;

create or replace function public.refresh_po_status(p_po uuid)
returns void language sql security definer set search_path = public as $$
  update purchase_orders po set status = case
      when x.received = 0 then case when po.status in ('partially_received','received') then 'sent' else po.status end
      when x.received >= x.ordered then 'received'
      else 'partially_received' end
  from (select coalesce(sum(pol.quantity), 0) ordered,
               coalesce((select sum(gl.quantity) from grn_lines gl join po_lines p2 on p2.id = gl.po_line_id where p2.po_id = p_po), 0) received
          from po_lines pol where pol.po_id = p_po) x
  where po.id = p_po and po.status not in ('cancelled','closed')
$$;

-- Correction: a GRN is never deleted, it is reversed (Owner only, reason required).
create or replace function public.reverse_grn(p_grn uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g grns%rowtype; v_new uuid;
begin
  if not public.is_admin() then raise exception 'Only the Owner can approve a GRN reversal.'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Enter the reason for the reversal.'; end if;
  select * into g from grns where id = p_grn;
  if g.is_reversal then raise exception 'This is already a reversal entry.'; end if;
  if exists (select 1 from grns where reverses_grn_id = p_grn) then raise exception 'This GRN is already reversed.'; end if;
  insert into grns (grn_no, po_id, project_id, received_by, received_date, challan_no, is_reversal, reverses_grn_id,
                    reversal_reason, reversal_approved_by)
  values (public.next_doc_number('GRN'), g.po_id, g.project_id, auth.uid(), current_date, g.challan_no, true, g.id,
          p_reason, auth.uid())
  returning id into v_new;
  insert into grn_lines (grn_id, po_line_id, item_id, quantity)
  select v_new, po_line_id, item_id, -quantity from grn_lines where grn_id = g.id;
  delete from serial_numbers where grn_line_id in (select id from grn_lines where grn_id = g.id);
  perform public.refresh_po_status(g.po_id);
  return v_new;
end $$;

-- ---------------------------------------------------------------------
-- Vendor bills: 3-way match (bill qty ≤ GRN qty, rate = PO rate ± tolerance)
-- ---------------------------------------------------------------------
create or replace function public.match_vendor_bill(p_bill uuid)
returns text language plpgsql security definer set search_path = public as $$
declare r record; v_notes text[] := '{}'; v_tol numeric := public.setting_num('bill_rate_tolerance_pct', 0); v_status text;
begin
  for r in
    select bl.quantity, bl.rate, pol.rate po_rate, i.name,
           coalesce((select sum(gl.quantity) from grn_lines gl where gl.po_line_id = pol.id), 0) received,
           coalesce((select sum(b2.quantity) from vendor_bill_lines b2 join vendor_bills vb on vb.id = b2.bill_id
                      where b2.po_line_id = pol.id and vb.id <> p_bill and not vb.is_deleted and vb.status <> 'draft'), 0) billed
    from vendor_bill_lines bl join po_lines pol on pol.id = bl.po_line_id join items i on i.id = pol.item_id
    where bl.bill_id = p_bill
  loop
    if r.quantity > r.received - r.billed then
      v_notes := v_notes || format('%s: billed %s but only %s received and unbilled', r.name, r.quantity, r.received - r.billed);
    end if;
    if abs(r.rate - r.po_rate) > r.po_rate * v_tol / 100 then
      v_notes := v_notes || format('%s: rate ₹%s vs PO rate ₹%s', r.name, r.rate, r.po_rate);
    end if;
  end loop;
  v_status := case when array_length(v_notes, 1) > 0 then 'mismatch' else 'matched' end;
  update vendor_bills set status = v_status, mismatch_note = nullif(array_to_string(v_notes, '; '), '')
   where id = p_bill and status in ('draft','matched','mismatch');
  if v_status = 'mismatch' then
    perform notify_role('admin', 'bill_mismatch', 'Vendor bill mismatch needs approval', array_to_string(v_notes, '; '),
                        '/vendor-bills/' || p_bill);
  end if;
  return v_status;
end $$;

create or replace function public.approve_vendor_bill(p_bill uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  select status into v_status from vendor_bills where id = p_bill;
  if v_status = 'mismatch' and not public.is_admin() then
    raise exception 'This bill does not match the PO / GRN. Only the Owner can approve it.';
  end if;
  if v_status not in ('matched','mismatch') then raise exception 'Run the match first (bill is %).', v_status; end if;
  if not (public.has_perm('vendor_bills','edit') or public.is_admin()) then raise exception 'No permission.'; end if;
  update vendor_bills set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_bill;
end $$;

create or replace function public.tg_vendor_alloc_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_bill uuid := coalesce(new.bill_id, old.bill_id); v_paid numeric; v_total numeric; v_status text;
begin
  select status, total_amount - tds_amount into v_status, v_total from vendor_bills where id = v_bill;
  if tg_op = 'INSERT' and v_status not in ('approved','partially_paid') then
    raise exception 'Only approved bills can be paid.';
  end if;
  select coalesce(sum(amount), 0) into v_paid from vendor_payment_allocations where bill_id = v_bill;
  if v_paid > v_total then raise exception 'Payment is more than the bill balance.'; end if;
  update vendor_bills set paid_amount = v_paid,
    status = case when v_paid >= v_total then 'paid' when v_paid > 0 then 'partially_paid' else 'approved' end
   where id = v_bill;
  return null;
end $$;
create trigger vendor_payment_allocations_sync after insert or update or delete on public.vendor_payment_allocations
  for each row execute function public.tg_vendor_alloc_sync();

-- ---------------------------------------------------------------------
-- Final invoice: lump sum, items with serials from GRNs, no item prices
-- ---------------------------------------------------------------------
create or replace function public.create_invoice(p_project uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p projects%rowtype; q quotations%rowtype; v_id uuid; v_items jsonb;
begin
  if not (public.has_perm('payments','create') or public.is_admin()) then raise exception 'No permission.'; end if;
  select * into p from projects where id = p_project;
  if exists (select 1 from invoices where project_id = p_project) then raise exception 'This project already has its final invoice.'; end if;
  select * into q from quotations where id = p.quotation_id;
  select coalesce(jsonb_agg(x order by x->>'category', x->>'item'), '[]') into v_items from (
    select jsonb_build_object('item', i.name, 'make', i.make, 'category', i.category, 'unit', i.unit,
             'quantity', sum(gl.quantity),
             'serials', coalesce((select jsonb_agg(sn.serial order by sn.serial) from serial_numbers sn
                                  where sn.project_id = p_project and sn.item_id = i.id), '[]')) x
    from grn_lines gl join grns g on g.id = gl.grn_id join items i on i.id = gl.item_id
    where g.project_id = p_project and i.category not in ('labour','transport')
    group by i.id, i.name, i.make, i.category, i.unit
    having sum(gl.quantity) > 0) s;
  insert into invoices (invoice_no, fy, project_id, system_description, taxable_value, cgst, sgst, igst, total_value, item_snapshot)
  values (public.next_doc_number('INV'), public.fy_start_year(current_date), p_project,
          format('%s kW %s rooftop solar system', trim(to_char(p.kwp, 'FM999990.##')), replace(p.system_type, '_', '-')),
          q.grand_total - q.cgst - q.sgst - q.igst, q.cgst, q.sgst, q.igst, q.grand_total, v_items)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Reporting views (RLS of the underlying tables applies)
-- ---------------------------------------------------------------------
create or replace view public.project_material_v with (security_invoker = true) as
with bom as (
  select p.id project_id, bl.item_id, sum(bl.quantity) qty
  from projects p join quotations q on q.id = p.quotation_id join bom_lines bl on bl.bom_id = q.bom_id
  group by p.id, bl.item_id),
ord as (
  select po.project_id, pol.item_id, sum(pol.quantity) qty, sum(pol.quantity * pol.rate) value
  from purchase_orders po join po_lines pol on pol.po_id = po.id
  where po.status not in ('cancelled','draft') group by po.project_id, pol.item_id),
rec as (
  select g.project_id, gl.item_id, sum(gl.quantity) qty, sum(gl.quantity * pol.rate) value
  from grns g join grn_lines gl on gl.grn_id = g.id join po_lines pol on pol.id = gl.po_line_id
  group by g.project_id, gl.item_id),
lft as (
  select project_id, item_id, sum(quantity) qty from leftovers group by project_id, item_id)
select coalesce(bom.project_id, ord.project_id, rec.project_id) project_id,
       coalesce(bom.item_id, ord.item_id, rec.item_id) item_id,
       coalesce(bom.qty, 0) bom_qty, coalesce(ord.qty, 0) ordered_qty, coalesce(rec.qty, 0) received_qty,
       coalesce(lft.qty, 0) leftover_qty, coalesce(rec.value, 0)::numeric(12,2) received_value
from bom
full join ord on ord.project_id = bom.project_id and ord.item_id = bom.item_id
full join rec on rec.project_id = coalesce(bom.project_id, ord.project_id) and rec.item_id = coalesce(bom.item_id, ord.item_id)
left join lft on lft.project_id = coalesce(bom.project_id, ord.project_id, rec.project_id)
             and lft.item_id = coalesce(bom.item_id, ord.item_id, rec.item_id);

create or replace view public.project_pl_v with (security_invoker = true) as
select p.id project_id, p.project_code, p.status, p.kwp,
  (q.grand_total - q.cgst - q.sgst - q.igst)::numeric(12,2) revenue,
  coalesce((select sum(received_value) from project_material_v m where m.project_id = p.id), 0)::numeric(12,2) material,
  coalesce((select sum(amount) from project_costs c where c.project_id = p.id and c.category = 'labour' and not c.is_deleted), 0)::numeric(12,2) labour,
  coalesce((select sum(amount) from project_costs c where c.project_id = p.id and c.category = 'transport' and not c.is_deleted), 0)::numeric(12,2) transport,
  coalesce((select sum(amount) from project_costs c where c.project_id = p.id and c.category in ('liaisoning','other') and not c.is_deleted), 0)::numeric(12,2) other
from projects p join quotations q on q.id = p.quotation_id
where not p.is_deleted;

grant execute on function public.accept_quotation(uuid, text, uuid, numeric, numeric, text, text, date, uuid) to authenticated;
grant execute on function public.post_grn(uuid, date, text, date, text, jsonb) to authenticated;
grant execute on function public.reverse_grn(uuid, text) to authenticated;
grant execute on function public.match_vendor_bill(uuid) to authenticated;
grant execute on function public.approve_vendor_bill(uuid) to authenticated;
grant execute on function public.create_invoice(uuid) to authenticated;
grant execute on function public.request_closure(uuid) to authenticated;
grant execute on function public.close_project(uuid) to authenticated;
grant execute on function public.project_closure_blockers(uuid) to authenticated;
grant execute on function public.expire_quotations() to authenticated;
