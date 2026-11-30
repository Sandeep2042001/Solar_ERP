-- =====================================================================
-- Solar EPC ERP · Phase 1 · 007 Row Level Security
-- Permissions are enforced in the database, not just hidden in the UI.
-- =====================================================================

-- Turn RLS on for every table in public.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Users, roles
-- ---------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

create policy roles_select on public.roles for select to authenticated using (true);
create policy roles_write  on public.roles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy role_permissions_select on public.role_permissions for select to authenticated using (true);
create policy role_permissions_write  on public.role_permissions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy user_roles_select on public.user_roles for select to authenticated using (true);
create policy user_roles_write  on public.user_roles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy activity_log_select on public.activity_log for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

-- doc_sequences: no policies → only reachable through next_doc_number().

-- ---------------------------------------------------------------------
-- Masters & settings: everyone signed in can read; settings editors write.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['states','districts','discoms','lead_sources','financiers',
    'bom_templates','bom_template_lines','central_subsidy_slabs','state_subsidy_rules',
    'milestone_template','instalment_templates','message_templates','terms_templates',
    'company_profile','app_settings'] loop
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_select', t);
    execute format($p$create policy %I on public.%I for all to authenticated
                   using (public.has_perm('settings','edit')) with check (public.has_perm('settings','edit'))$p$,
                   t || '_write', t);
  end loop;
end $$;

-- Items and vendors: purchase team maintains them too.
create policy items_select on public.items for select to authenticated using (true);
create policy items_write on public.items for all to authenticated
  using (public.has_perm('settings','edit') or public.has_perm('procurement','edit'))
  with check (public.has_perm('settings','edit') or public.has_perm('procurement','edit'));

create policy vendors_select on public.vendors for select to authenticated
  using (public.has_perm('procurement','view') or public.has_perm('vendor_bills','view') or public.has_perm('settings','view'));
create policy vendors_write on public.vendors for all to authenticated
  using (public.has_perm('settings','edit') or public.has_perm('procurement','edit'))
  with check (public.has_perm('settings','edit') or public.has_perm('procurement','edit'));

-- ---------------------------------------------------------------------
-- Leads: All / Own / Assigned scope
-- ---------------------------------------------------------------------
create or replace function public.can_see_lead(p_lead_id uuid, p_assigned uuid, p_created uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.perm_scope('leads')
    when 'all' then true
    when 'own' then p_assigned = auth.uid() or p_created = auth.uid()
    when 'assigned' then p_assigned = auth.uid()
      or exists (select 1 from surveys s where s.lead_id = p_lead_id and s.engineer_id = auth.uid())
    else false end
$$;

create policy leads_select on public.leads for select to authenticated
  using (public.has_perm('leads','view') and public.can_see_lead(id, assigned_to, created_by)
         and (not is_deleted or public.is_admin()));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.has_perm('leads','create')
              and (public.perm_scope('leads') = 'all' or assigned_to = auth.uid()));
create policy leads_update on public.leads for update to authenticated
  using (public.has_perm('leads','edit') and public.can_see_lead(id, assigned_to, created_by))
  with check (public.has_perm('leads','edit')
              and (public.perm_scope('leads') = 'all' or assigned_to = auth.uid() or created_by = auth.uid()));
create policy leads_delete on public.leads for delete to authenticated using (public.is_admin());

create policy lead_activities_select on public.lead_activities for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));
create policy lead_activities_insert on public.lead_activities for insert to authenticated
  with check (created_by = auth.uid() and kind in ('note','call','whatsapp')
              and exists (select 1 from public.leads l where l.id = lead_id));
-- Only the Owner may move timeline entries (used when merging duplicate leads).
create policy lead_activities_admin_update on public.lead_activities for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy customers_select on public.customers for select to authenticated
  using (public.has_perm('leads','view') or public.has_perm('projects','view') or public.has_perm('payments','view'));
create policy customers_insert on public.customers for insert to authenticated
  with check (public.has_perm('leads','create'));
create policy customers_update on public.customers for update to authenticated
  using (public.has_perm('leads','edit') or public.has_perm('projects','edit'))
  with check (public.has_perm('leads','edit') or public.has_perm('projects','edit'));

-- ---------------------------------------------------------------------
-- Generic module policies for the remaining tables.
-- view → select, create → insert, edit → update, admin → delete.
-- Scope refinements for surveys and projects follow below.
-- ---------------------------------------------------------------------
create or replace function public.apply_module_policies(p_table text, p_module text, p_with_select boolean default true)
returns void language plpgsql as $$
begin
  if p_with_select then
    execute format($p$create policy %I on public.%I for select to authenticated using (public.has_perm(%L,'view'))$p$,
                   p_table || '_select', p_table, p_module);
  end if;
  execute format($p$create policy %I on public.%I for insert to authenticated with check (public.has_perm(%L,'create'))$p$,
                 p_table || '_insert', p_table, p_module);
  execute format($p$create policy %I on public.%I for update to authenticated
                    using (public.has_perm(%L,'edit') or public.has_perm(%L,'approve'))
                    with check (public.has_perm(%L,'edit') or public.has_perm(%L,'approve'))$p$,
                 p_table || '_update', p_table, p_module, p_module, p_module, p_module);
  execute format($p$create policy %I on public.%I for delete to authenticated using (public.is_admin())$p$,
                 p_table || '_delete', p_table);
end $$;

-- Survey & BOM (surveys get a scoped select below)
select public.apply_module_policies('surveys', 'survey', false);
create policy surveys_select on public.surveys for select to authenticated
  using (public.has_perm('survey','view') and
         (public.perm_scope('survey') <> 'assigned' or engineer_id = auth.uid()));
select public.apply_module_policies('survey_photos', 'survey');
select public.apply_module_policies('boms', 'survey');
select public.apply_module_policies('bom_lines', 'survey');

-- Quotation
select public.apply_module_policies('quotations', 'quotation');
select public.apply_module_policies('quote_lines', 'quotation');
select public.apply_module_policies('quote_instalments', 'quotation');

-- Projects (scoped select)
select public.apply_module_policies('projects', 'projects', false);
create policy projects_select on public.projects for select to authenticated
  using (public.has_perm('projects','view') and (
    case public.perm_scope('projects')
      when 'all' then true
      when 'assigned' then manager_id = auth.uid()
      when 'own' then exists (select 1 from public.leads l where l.id = lead_id
                                and (l.assigned_to = auth.uid() or l.created_by = auth.uid()))
      else false end));
select public.apply_module_policies('project_milestones', 'projects');
select public.apply_module_policies('milestone_photos', 'projects');
select public.apply_module_policies('project_documents', 'projects');
select public.apply_module_policies('project_costs', 'projects');

-- Procurement
select public.apply_module_policies('purchase_requisitions', 'procurement');
select public.apply_module_policies('pr_lines', 'procurement');
select public.apply_module_policies('rfqs', 'procurement');
select public.apply_module_policies('rfq_quotes', 'procurement');
select public.apply_module_policies('purchase_orders', 'procurement');
select public.apply_module_policies('po_lines', 'procurement');

-- GRN & site material
select public.apply_module_policies('grns', 'grn');
select public.apply_module_policies('grn_lines', 'grn');
select public.apply_module_policies('serial_numbers', 'grn');
select public.apply_module_policies('leftovers', 'grn');

-- Subsidy
select public.apply_module_policies('subsidies', 'subsidy');

-- Customer payments & loans
select public.apply_module_policies('loans', 'payments');
select public.apply_module_policies('instalments', 'payments');
select public.apply_module_policies('receipts', 'payments');
select public.apply_module_policies('receipt_allocations', 'payments');
select public.apply_module_policies('invoices', 'payments');

-- Vendor bills & payments
select public.apply_module_policies('vendor_bills', 'vendor_bills');
select public.apply_module_policies('vendor_bill_lines', 'vendor_bills');
select public.apply_module_policies('vendor_payments', 'vendor_bills');
select public.apply_module_policies('vendor_payment_allocations', 'vendor_bills');

-- Notifications: only your own
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Functions the app calls directly
grant execute on function public.next_doc_number(text, date) to authenticated;
grant execute on function public.has_perm(text, text, uuid) to authenticated;
grant execute on function public.perm_scope(text, uuid) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;
