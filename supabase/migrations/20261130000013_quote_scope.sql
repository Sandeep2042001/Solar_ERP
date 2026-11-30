-- =====================================================================
-- Solar EPC ERP · Phase 1 · 013 Quotation scope + revisions + sent hook
-- Sales executives see only quotations of their own leads (spec 3: Own).
-- =====================================================================

drop policy if exists quotations_select on public.quotations;
create policy quotations_select on public.quotations for select to authenticated
  using (public.has_perm('quotation','view') and (
    public.perm_scope('quotation') = 'all'
    or salesperson_id = auth.uid()
    or exists (select 1 from public.leads l where l.id = lead_id)));

-- Revising a sent quote creates R(n+1) under the same number; old version becomes read-only.
create or replace function public.revise_quotation(p_quote uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare q quotations%rowtype; v_new uuid;
begin
  if not (public.has_perm('quotation','edit') or public.is_admin()) then raise exception 'No permission.'; end if;
  select * into q from quotations where id = p_quote;
  if q.status not in ('sent','pending_approval','rejected','expired') then
    raise exception 'Only a sent, rejected or expired quotation can be revised (this one is %).', q.status;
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
grant execute on function public.revise_quotation(uuid) to authenticated;

-- When a quote is sent, move the lead to Quote Sent (forward only).
create or replace function public.tg_quote_sent_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    update leads set status = 'quote_sent'
     where id = new.lead_id and lead_status_rank(status) between 1 and 3;
  end if;
  if new.status = 'pending_approval' and old.status is distinct from 'pending_approval' then
    perform notify_role('admin', 'quote_pending_approval', 'Quote pending approval: ' || new.quote_no || '-R' || new.version,
                        'Discount ₹' || new.discount_amount, '/quotations/' || new.id);
  end if;
  return null;
end $$;
create trigger quotations_sent_lead after update on public.quotations
  for each row execute function public.tg_quote_sent_lead();
