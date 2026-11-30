-- =====================================================================
-- Solar EPC ERP · Phase 1 · 012 Survey scheduling from the lead page
-- Sales schedules the survey (spec 5) even though they only view surveys.
-- =====================================================================

create or replace function public.schedule_survey(p_lead uuid, p_engineer uuid, p_at timestamptz)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; l leads%rowtype;
begin
  if not (public.has_perm('leads','edit') or public.has_perm('survey','create') or public.is_admin()) then
    raise exception 'You do not have permission to schedule surveys.';
  end if;
  select * into l from leads where id = p_lead;
  if l.id is null or not public.can_see_lead(l.id, l.assigned_to, l.created_by) then
    raise exception 'Lead not found.';
  end if;
  if l.status in ('won','lost','junk') then raise exception 'This lead is closed.'; end if;
  insert into surveys (lead_id, engineer_id, scheduled_at, created_by, updated_by)
  values (p_lead, p_engineer, p_at, auth.uid(), auth.uid()) returning id into v_id;
  if public.lead_status_rank(l.status) < public.lead_status_rank('survey_scheduled') then
    update leads set status = 'survey_scheduled' where id = p_lead;
  end if;
  insert into lead_activities (lead_id, kind, body, created_by)
  values (p_lead, 'system', 'Survey scheduled for ' || to_char(p_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM'), auth.uid());
  if p_engineer is distinct from auth.uid() then
    perform notify_user(p_engineer, 'survey_scheduled', 'Survey: ' || l.customer_name,
      to_char(p_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM') || ' · ' || coalesce(l.address, l.city, ''),
      '/surveys/' || v_id);
  end if;
  return v_id;
end $$;

grant execute on function public.schedule_survey(uuid, uuid, timestamptz) to authenticated;

-- Engineers need to read the lead of a survey assigned to them (already covered by
-- can_see_lead 'assigned' scope). Sales need to read surveys of their own leads.
drop policy if exists surveys_select on public.surveys;
create policy surveys_select on public.surveys for select to authenticated
  using (
    (public.has_perm('survey','view') and (public.perm_scope('survey') <> 'assigned' or engineer_id = auth.uid()))
    or exists (select 1 from public.leads l where l.id = lead_id)
  );
