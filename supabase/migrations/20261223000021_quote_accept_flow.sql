-- =====================================================================
-- Solar EPC ERP · 021 Quotation acceptance flow
-- Draft → Sent → (Negotiation) → Accepted → project created automatically.
-- Sent / Negotiation can also be closed as Lost or Junk.
-- =====================================================================

-- Accept from Sent or Negotiation.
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
  if q.status not in ('sent','negotiation') then
    raise exception 'Only a Sent or Negotiation quotation can be accepted (this one is %).', q.status;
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

-- Revise also from Negotiation.
create or replace function public.revise_quotation(p_quote uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare q quotations%rowtype; v_new uuid;
begin
  if not (public.has_perm('quotation','edit') or public.is_admin()) then raise exception 'No permission.'; end if;
  select * into q from quotations where id = p_quote;
  if q.status not in ('sent','negotiation','pending_approval','rejected','expired') then
    raise exception 'Only a sent, negotiation, rejected or expired quotation can be revised (this one is %).', q.status;
  end if;
  if exists (select 1 from quotations where quote_no = q.quote_no and version > q.version) then
    raise exception 'A newer revision already exists.';
  end if;
  insert into quotations (quote_no, version, lead_id, bom_id, salesperson_id, quote_date, valid_until, site_address, kwp,
    system_type, package_pricing, place_of_supply, subtotal, discount_type, discount_value, discount_amount, cgst, sgst, igst,
    grand_total, central_subsidy, state_subsidy, annual_generation_kwh, annual_savings, payback_years, terms, warranty_summary, status)
  select quote_no, version + 1, lead_id, bom_id, salesperson_id, current_date,
    current_date + public.setting_num('quote_validity_days', 15)::int, site_address, kwp, system_type, package_pricing,
    place_of_supply, subtotal, discount_type, discount_value, discount_amount, cgst, sgst, igst, grand_total, central_subsidy,
    state_subsidy, annual_generation_kwh, annual_savings, payback_years, terms, warranty_summary, 'draft'
  from quotations where id = p_quote returning id into v_new;
  insert into quote_lines (quotation_id, item_id, description, make, quantity, unit, rate, gst_rate, sort_order)
  select v_new, item_id, description, make, quantity, unit, rate, gst_rate, sort_order from quote_lines where quotation_id = p_quote;
  insert into quote_instalments (quotation_id, name, payer, mode, value, amount, trigger, milestone_code, fixed_date, sort_order)
  select v_new, name, payer, mode, value, amount, trigger, milestone_code, fixed_date, sort_order from quote_instalments where quotation_id = p_quote;
  update quotations set status = 'revised' where id = p_quote;
  return v_new;
end $$;

-- Negotiation quotes expire like sent ones.
create or replace function public.expire_quotations()
returns int language sql security definer set search_path = public as $$
  with u as (
    update quotations set status = 'expired'
    where status in ('sent','negotiation','pending_approval') and valid_until < current_date
    returning 1)
  select count(*)::int from u
$$;

-- Quote moved to Negotiation → lead moves to Negotiation (forward only).
create or replace function public.tg_quote_negotiation_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'negotiation' and old.status is distinct from 'negotiation' then
    update leads set status = 'negotiation'
     where id = new.lead_id and lead_status_rank(status) between 1 and 4;
  end if;
  return null;
end $$;
drop trigger if exists quotations_negotiation_lead on public.quotations;
create trigger quotations_negotiation_lead after update on public.quotations
  for each row execute function public.tg_quote_negotiation_lead();

-- Lead moved to Negotiation by hand → its sent quotation follows.
create or replace function public.tg_lead_negotiation_quote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'negotiation' and old.status is distinct from 'negotiation' then
    update quotations set status = 'negotiation' where lead_id = new.id and status = 'sent';
  end if;
  return null;
end $$;
drop trigger if exists leads_negotiation_quote on public.leads;
create trigger leads_negotiation_quote after update of status on public.leads
  for each row execute function public.tg_lead_negotiation_quote();

-- Close a sent / negotiation quotation as Lost or Junk.
-- The lead follows when it has no other open quotation.
create or replace function public.close_quotation(p_quote uuid, p_outcome text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q quotations%rowtype; v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not (public.has_perm('quotation','edit') or public.is_admin()) then
    raise exception 'You do not have permission to change quotations.';
  end if;
  if p_outcome not in ('lost','junk') then raise exception 'Choose Lost or Junk.'; end if;
  select * into q from quotations where id = p_quote for update;
  if q.id is null then raise exception 'Quotation not found.'; end if;
  if q.status not in ('sent','negotiation','pending_approval','expired') then
    raise exception 'Only a sent or negotiation quotation can be closed (this one is %).', q.status;
  end if;
  if p_outcome = 'lost' and v_reason is null then
    raise exception 'Enter the reason the customer did not go ahead.';
  end if;
  update quotations set status = 'rejected',
         rejected_reason = case when p_outcome = 'junk' then 'Junk' || coalesce(': ' || v_reason, '') else v_reason end
   where id = q.id;
  if not exists (select 1 from quotations where lead_id = q.lead_id and id <> q.id
                   and status in ('draft','pending_approval','sent','negotiation')) then
    update leads set status = p_outcome::lead_status,
           lost_reason = case when p_outcome = 'lost' then v_reason else lost_reason end
     where id = q.lead_id and status not in ('won','lost','junk');
  end if;
end $$;
grant execute on function public.close_quotation(uuid, text, text) to authenticated;
